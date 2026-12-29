# 任务：任务提醒编辑器加载失败被伪装成「没有提醒」（规划：五狗；执行：ZCode）

仓库 /Users/k/Documents/ZCode/Organize，基线 master `a35cae9`（#390 已合并）。只做下面这件事，不要扩大范围。

## 背景
`docs/design/migration-plan.md` 测试矩阵「data & network」：失败可重试、不假装成功、状态配文字。#381–#390 已修完笔记列表 / 收藏夹 / 标签列表 / 标签详情 / 倒数日 / 构思画布列表 / 资料库稍后读 / 经验复盘列表 / 任务模板对话框 / 任务附件对话框的同类问题。#390 的 TASK 明确把 **任务提醒编辑器** `apps/web/components/tasks/task-reminders-editor.tsx` 留作后续。规划方核查属实：

1. `loadReminders`（约 28–39 行）：`const { data, error } = await supabase.from("task_reminders")...` 虽读了 `error`，但失败时只 `toast({ title: "读取提醒失败" })` 然后 `return`，**不设 loadError**。`reminders` 初值是 `[]`，无 `loading` state → 区块标题仍显示 `0/3`，列表区空白，把加载失败伪装成「当前没有提醒」。
2. 已有提醒时再刷新（例如添加成功后 `await loadReminders()`）：error 分支碰巧没 `setReminders([])`（保留了上次成功快照），但没有任何行内错误条 / 重试按钮，用户只看到一闪而过的 toast，不知道当前列表可能过期；若首屏就失败，则永远是空白的「0/3」。
3. toast 没有离线门控（参考 task-attachments / task-templates / lessons / reading：在线才 destructive toast，离线由顶栏角标表达；`isOnline()` 来自 `@/lib/offline/network`）。
4. 全文件无 `loadError` state、无 `loading` state、无重试入口。

应对齐 #389/#390 模式：抽出可单测纯函数 + 编辑器接线 loadError / 保留快照 / 错误空态 + 重试。

**注意**：已有 `apps/web/lib/tasks/reminders.ts`（预设、label、fireAt 等），**不要改它**。本任务新建独立文件，例如 `apps/web/lib/tasks/reminders-list-load.ts`（名称勿与现有 `reminders.ts` 冲突）。

## 目标
1. **纯函数（便于单测）**：新建 `apps/web/lib/tasks/reminders-list-load.ts`，导出例如
   - 常量 `TASK_REMINDERS_LIST_LOAD_ERROR_MESSAGE = "任务提醒加载失败"`（或等价中文，与 UI 一致即可）；
   - `nextRemindersAfterLoad({ previous, data, error }: { previous: TaskReminder[]; data: TaskReminder[] | null; error: { message?: string } | null }): { reminders: TaskReminder[]; loadError: string | null }`：
     - 有 `error`（或 `data === null` 且视为失败）→ `reminders: previous`，`loadError` 为有意义文案（优先 `error.message` trim 后非空，否则用常量）；
     - 成功 → `reminders: data ?? []`，`loadError: null`。
   同目录新建 `reminders-list-load.test.ts`，至少覆盖：成功替换并清错；失败保留非空 previous 并透传 message；message 空白回退常量；data 为 null 无 error 亦按失败；首屏失败 previous=[] 时 reminders 仍为 [] 且有 loadError；成功空数组 → `[]` 且 loadError null。
2. **组件改动**（`apps/web/components/tasks/task-reminders-editor.tsx`）：
   - 新增 `loadError: string | null` state；建议同时补 `loading: boolean`（首屏 true，结束后 false），避免首屏空白闪一下被当成「没有提醒」；可用 `remindersRef` 保留上次成功快照供 load 读取（避免闭包旧值）。
   - `loadReminders`：
     - 失败：用纯函数设 reminders/loadError（保留 previous）、在线则 destructive toast（文案可用常量或「读取提醒失败」），**不要**在失败路径 `setReminders([])`。
     - 成功：清 loadError，`setReminders(data)`。
     - loading：开始 true、结束 false（若引入 loading）。
   - 渲染（提醒列表区，约 98–121 行附近）：
     - `loading && reminders.length === 0` → 简短加载提示（可用 text-sm text-muted-foreground「加载中…」，或小型 spinner；保持现有布局紧凑，勿大改 section 结构）；
     - `loadError && reminders.length === 0` → 错误提示（标题/文案用失败文案，**不要**让 UI 看起来像正常「0 条提醒」）+ outline/sm 重试（清 loadError 后重新 loadReminders）；可用简单 `role="alert"` + Button，样式对齐 task-attachments-dialog / task-templates-dialog；
     - `reminders.length === 0 && !loadError && !loading` → 维持现有空白列表 + 添加控件（真正空库）；
     - `reminders.length > 0 && loadError` → 继续显示提醒列表，上方 `role="alert"` 行内提示 + outline/sm 重试；
     - 标题旁的 `{reminders.length}/3`：有 loadError 且无快照时可用「?/3」或仍显示 0/3 但必须有错误区，二选一写进 PROGRESS；优先保留数字逻辑简单（0/3 + 错误区即可）。
   - 删除成功路径已乐观更新；若使用 `remindersRef`，删除成功时同步过滤 ref，避免下次刷新失败时从旧快照「复活」已删提醒。
3. **勿做**：不改 `lib/tasks/reminders.ts` 的预设/label/fireAt、不改添加/删除提醒的业务规则（最多 3 条、去重、需先设日期）、不改 `task-attachments-dialog` / `task-templates-dialog`、不改任务详情页其它区块、不改 `globals.css`、不借机重构 Select/布局。真的空库（成功 0 条）行为保持不变。

## 执行步骤（按顺序，一步做完再做下一步）
1. `git checkout master && git pull origin master`（osxkeychain 挂起就用 `git -c 'credential.helper=!gh auth git-credential' pull origin master`），确认 HEAD 为 `a35cae9` 或更新；`git checkout -b fix/task-reminders-load-honesty`。**提交时只 add 本任务相关业务文件与本 handoff 的 PROGRESS.md**；不要把其它未跟踪的 `docs/handoff/*` 或 stash 外的旧 PROGRESS 塞进业务 PR。
2. 读 `apps/web/components/tasks/task-reminders-editor.tsx` 的 load 与空态渲染、参考 `lib/tasks/attachments-list-load.ts` 与 `task-attachments-dialog.tsx` 的 loadError UI，逐条核对背景 1–4 是否属实，写进 PROGRESS.md。并 `rg -n "读取提醒失败|task_reminders" apps/web` 确认测试/e2e 依赖。若与描述不符（例如已被修过），停下写 PROGRESS.md + HANDOFF.md 退出，交给规划方。
3. 按「目标 1–2」做最小修改。
4. 测试（不新装依赖，vitest）：新用例全过；全量 `vitest run` 保持通过（基线 **1975 passed / 2 skipped**，只能多不能少，不能有失败）。
5. 本地验证并把命令与退出码写进 PROGRESS.md（仓库根目录跑）：
   - `corepack pnpm -C apps/web exec tsc --noEmit`
   - `corepack pnpm -C apps/web lint`
   - `corepack pnpm -C apps/web exec vitest run`（记录 passed/skipped）
   - **不要在本地跑 e2e**（会占用 3000 端口上的服务）。
6. 提交 → push → `gh pr create` → 等 CI 五项（verify / db-test / e2e-test / sw-e2e / collab-e2e）全绿 → `gh pr merge --squash --delete-branch`。不 force push、不直推 master。每步追加 PROGRESS.md。CI 失败先看日志判断是否与本改动有关；无关的已知 flake 可 `gh run rerun --failed` 一次。
7. 遇额度/限流/配额报错或额度剩约 3%：写 HANDOFF.md + PROMPT.md 后退出，不要硬撑。

## 完成定义
- PR 已 squash 合并进 master，本地 master 已 pull。
- 任务提醒列表请求失败不再伪装成正常「0 条提醒」：有错误提示 + 重试；已有列表在刷新失败时保留并有行内提示；离线不弹 destructive toast。
- 纯函数单测覆盖上述分支；tsc/lint/vitest 全绿；CI 五项全绿。
