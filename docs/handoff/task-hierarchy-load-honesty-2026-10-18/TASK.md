# 任务：任务层级面板（父/子任务）加载失败被伪装成「没有子任务 / 没有上级」（规划：五狗；执行：ZCode）

仓库 /Users/k/Documents/ZCode/Organize，基线 master `e31e06a`（#391 已合并）。只做下面这件事，不要扩大范围。

## 背景
`docs/design/migration-plan.md` 测试矩阵「data & network」：失败可重试、不假装成功、状态配文字。#381–#391 已修完笔记列表 / 收藏夹 / 标签列表 / 标签详情 / 倒数日 / 构思画布列表 / 资料库稍后读 / 经验复盘列表 / 任务模板对话框 / 任务附件对话框 / 任务提醒编辑器的同类问题。任务详情页与侧栏详情的 checklist/tags/attachments/activities 次要数据已由 #367/#368 收口；**任务层级面板** `apps/web/components/tasks/task-hierarchy.tsx`（详情页与 `TaskInlineDetail` 共用）仍未诚实处理加载失败。规划方核查属实：

1. `loadHierarchy`（约 35–49 行）：`Promise.all` 查子任务列表（`parent_task_id = task.id`）与可选上级任务（`task.parent_task_id` 时 `maybeSingle`），**从不读 `error`**。失败时 `childrenResult.data` 为 null → `setChildren((data || []) as Task[])` 写成空数组；`setParent((data as Task | null) || null)` 写成 null。无 `loadError` / `loading` / toast / 重试 → 区块标题仍是「子任务」、列表空白 + 底部「添加子任务」输入框仍在，把加载失败伪装成「当前没有子任务 / 没有上级」。
2. 已有子任务后再刷新（例如添加子任务成功后乐观更新之外的重载、或切回同一任务）：失败路径同样 `data || []`，**会用空数组覆盖上次成功快照**，比提醒/附件编辑器更糟。
3. toast 完全没有（连「读取失败」都没有）；也无 `isOnline()` 门控。
4. 全文件无 `loadError` state、无 `loading` state、无重试入口。切 `task.id` 时也未先清空 children/parent（当前靠失败变 `[]` 掩盖；接「失败保留快照」后**必须**在切任务时重置，否则会把上一个任务的子任务留给新任务）。
5. 无 `parent_task_id` 时父查询是 `Promise.resolve({ data: null })`（无 error）——这是合法「无上级」，**不要**当成失败。

应对齐 #389–#391 模式：抽出可单测纯函数 + 组件接线 loadError / 保留快照 / 错误空态 + 重试；切任务重置。

**注意**：已有 `task-hierarchy.test.tsx`（重复子任务下一实例生成失败 toast，#375 一带），**不要破坏其既有用例**；本任务新建独立 `lib/tasks/hierarchy-list-load.ts`（名称勿与组件文件混淆），不要改 `lib/tasks/recurring.ts` / `atomic-update.ts` / 添加·完成子任务业务逻辑。

## 目标
1. **纯函数（便于单测）**：新建 `apps/web/lib/tasks/hierarchy-list-load.ts`，导出例如
   - 常量 `TASK_HIERARCHY_LIST_LOAD_ERROR_MESSAGE = "任务层级加载失败"`（或等价中文，与 UI 一致即可）；
   - `nextHierarchyAfterLoad({ previousChildren, previousParent, children, parent }: { previousChildren: Task[]; previousParent: Task | null; children: { data: Task[] | null; error: { message?: string } | null }; parent: { data: Task | null; error: { message?: string } | null } | null }): { children: Task[]; parent: Task | null; loadError: string | null }`：
     - `parent === null` 表示「本任务无 parent_task_id、跳过父查询」→ 父结果视为成功且 `parent: null`，不计入失败；
     - 子查询有 `error` 或 `data === null` → 该侧保留 `previousChildren`，并记失败；
     - 父查询（非跳过）有 `error` → 该侧保留 `previousParent`，并记失败（`data === null` 且无 error 是 maybeSingle 未找到，视为成功 `parent: null`）；
     - 任一侧失败 → `loadError` 为有意义文案（优先第一个非空 `error.message` trim，否则用常量）；两侧都成功 → 用新 data，`loadError: null`。
   同目录新建 `hierarchy-list-load.test.ts`，至少覆盖：两侧成功替换并清错；仅子失败保留 previousChildren、parent 仍更新、有 loadError；仅父失败（有 error）保留 previousParent、children 仍更新；父跳过（parent 入参 null）不产生 loadError；子 data null 无 error 亦按失败；message 空白回退常量；首屏失败 previous 皆空时 children=[] / parent=null 且有 loadError；成功空子数组 → `[]` 且 loadError null；父 maybeSingle 成功 data=null（无上级记录）→ parent null 且无错。
2. **组件改动**（`apps/web/components/tasks/task-hierarchy.tsx`）：
   - 新增 `loadError: string | null` state；建议同时补 `loading: boolean`（首屏 / 切任务后 true，结束后 false）；用 `childrenRef` / `parentRef` 保留上次成功快照供 load 读取（避免闭包旧值）。
   - `loadHierarchy`：
     - 解构完整 `{ data, error }`；无 `parent_task_id` 时父入参传 `null`（跳过）；
     - 用纯函数得到 plan，设 children/parent/loadError；失败时在线则 destructive toast（`isOnline()` 来自 `@/lib/offline/network`，文案可用常量），**不要**在失败路径对失败侧 `setChildren([])` / 无故清 parent；
     - loading：开始 true、结束 false（若引入 loading）。
   - `useEffect([task.id, task.parent_task_id])`：切任务时先 `setChildren([])`、`setParent(null)`、`setLoadError(null)`、同步清空 refs，再 `setTitle("")` 与 `loadHierarchy()`，**绝不能**把上一任务的子任务/上级留给新任务。
   - 渲染（约 186–260 行）：
     - `loading && children.length === 0 && !parent` → 简短「加载中…」（text-sm text-muted-foreground；保持布局紧凑）；
     - `loadError && children.length === 0 && !parent` → `role="alert"` 错误提示（**不要**看起来像正常空子任务）+ outline/sm 重试（清 loadError 后重新 loadHierarchy）；样式对齐 task-attachments-dialog / task-reminders-editor；
     - 真正空（无 loadError、非 loading）→ 维持现有：无上级按钮、空子列表、底部添加输入；
     - `(children.length > 0 || parent) && loadError` → 继续显示已有上级/子任务列表，上方 `role="alert"` 行内提示 + outline/sm 重试；
     - 有 loadError 时仍可保留添加输入（或暂时禁用，二选一写进 PROGRESS；优先保留输入以免扩大行为变化）。
   - 添加子任务成功路径已乐观更新；若使用 refs，插入/回滚/完成状态变更时同步更新 `childrenRef`，避免下次刷新失败时从旧快照「丢改动」或「复活」。
3. **勿做**：不改添加/完成子任务的离线队列与 `requestNextRecurringTask` 逻辑、不改 `task-hierarchy.test.tsx` 既有重复任务用例的语义（若改动导致 mock 需微调 load 查询的 error 字段，保持原断言通过即可）、不改 `task-inline-detail` / `tasks/[id]/page` 其它区块、不改 checklist「子任务」那套（那是 `task_checklists`，本面板是父子 `tasks` 行）、不改 `globals.css`、不借机重构布局。真的空库（成功 0 条子任务、无上级）行为保持不变。

## 执行步骤（按顺序，一步做完再做下一步）
1. `git checkout master && git pull origin master`（osxkeychain 挂起就用 `git -c 'credential.helper=!gh auth git-credential' pull origin master`），确认 HEAD 为 `e31e06a` 或更新；`git checkout -b fix/task-hierarchy-load-honesty`。**提交时只 add 本任务相关业务文件与本 handoff 的 PROGRESS.md**；不要把其它未跟踪的 `docs/handoff/*` 或 stash 外的旧 PROGRESS 塞进业务 PR。
2. 读 `apps/web/components/tasks/task-hierarchy.tsx` 的 load 与渲染、参考 `lib/tasks/reminders-list-load.ts` / `task-reminders-editor.tsx` 的 loadError UI，逐条核对背景 1–5 是否属实，写进 PROGRESS.md。并 `rg -n "任务层级|上级任务|添加子任务" apps/web` 确认测试/e2e 依赖。若与描述不符（例如已被修过），停下写 PROGRESS.md + HANDOFF.md 退出，交给规划方。
3. 按「目标 1–2」做最小修改。
4. 测试（不新装依赖，vitest）：新用例全过；既有 `task-hierarchy.test.tsx` 全过；全量 `vitest run` 保持通过（基线 **1981 passed / 2 skipped**，只能多不能少，不能有失败）。
5. 本地验证并把命令与退出码写进 PROGRESS.md（仓库根目录跑）：
   - `corepack pnpm -C apps/web exec tsc --noEmit`
   - `corepack pnpm -C apps/web lint`
   - `corepack pnpm -C apps/web exec vitest run`（记录 passed/skipped）
   - **不要在本地跑 e2e**（会占用 3000 端口上的服务）。
6. 提交 → push → `gh pr create` → 等 CI 五项（verify / db-test / e2e-test / sw-e2e / collab-e2e）全绿 → `gh pr merge --squash --delete-branch`。不 force push、不直推 master。每步追加 PROGRESS.md。CI 失败先看日志判断是否与本改动有关；无关的已知 flake 可 `gh run rerun --failed` 一次。
7. 遇额度/限流/配额报错或额度剩约 3%：写 HANDOFF.md + PROMPT.md 后退出，不要硬撑。

## 完成定义
- PR 已 squash 合并进 master，本地 master 已 pull。
- 任务层级（父/子）请求失败不再伪装成正常「没有子任务 / 没有上级」：有错误提示 + 重试；已有列表在刷新失败时保留并有行内提示；切任务不泄漏上一任务快照；离线不弹 destructive toast。
- 纯函数单测覆盖上述分支；tsc/lint/vitest 全绿；CI 五项全绿。
