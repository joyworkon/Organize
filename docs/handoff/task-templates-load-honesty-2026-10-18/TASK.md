# 任务：任务模板对话框加载失败被伪装成「还没有任务模板」（规划：五狗；执行：ZCode）

仓库 /Users/k/Documents/ZCode/Organize，基线 master `8a353a7`（#388 已合并）。只做下面这件事，不要扩大范围。

## 背景
`docs/design/migration-plan.md` 测试矩阵「data & network」：失败可重试、不假装成功、状态配文字。#381–#388 已修完笔记列表 / 收藏夹 / 标签列表 / 标签详情 / 倒数日 / 构思画布列表 / 资料库稍后读 / 经验复盘列表的同类问题。规划方核查发现**任务模板对话框** `apps/web/components/tasks/task-templates-dialog.tsx` 仍不诚实：

1. `loadTemplates`（约 75–87 行）：`const { data, error } = await supabase.from("task_templates")...` 虽读了 `error`，但失败时只 `toast({ title: "读取模板失败" })` 然后 `return`，**不设 loadError**。`templates` 初值是 `[]`，`loading` 已变 false → 落到约 288–294 行「还没有任务模板」空态，把加载失败伪装成空库。
2. 已有模板时再打开/刷新：error 分支碰巧没 `setTemplates([])`（保留了上次成功快照），但没有任何行内错误条 / 重试按钮，用户只看到一闪而过的 toast，不知道当前列表可能过期。
3. toast 没有离线门控（参考 lessons/reading/canvas：在线才 destructive toast，离线由顶栏角标表达；`isOnline()` 来自 `@/lib/offline/network`）。
4. 全文件无 `loadError` state、无重试入口。

应对齐 #387/#388 模式：抽出可单测纯函数 + 对话框接线 loadError / 保留快照 / 错误空态 + 重试。

## 目标
1. **纯函数（便于单测）**：新建 `apps/web/lib/tasks/templates-list-load.ts`，导出例如
   - 常量 `TASK_TEMPLATES_LIST_LOAD_ERROR_MESSAGE = "任务模板加载失败"`（或等价中文，与 UI 一致即可）；
   - `nextTemplatesAfterLoad({ previous, data, error }: { previous: TaskTemplate[]; data: TaskTemplate[] | null; error: { message?: string } | null }): { templates: TaskTemplate[]; loadError: string | null }`：
     - 有 `error`（或 `data === null` 且视为失败）→ `templates: previous`，`loadError` 为有意义文案（优先 `error.message` trim 后非空，否则用常量）；
     - 成功 → `templates: data ?? []`，`loadError: null`。
   同目录新建 `templates-list-load.test.ts`，至少覆盖：成功替换并清错；失败保留非空 previous 并透传 message；message 空白回退常量；data 为 null 无 error 亦按失败；首屏失败 previous=[] 时 templates 仍为 [] 且有 loadError；成功空数组 → `[]` 且 loadError null。
2. **组件改动**（`apps/web/components/tasks/task-templates-dialog.tsx`）：
   - 新增 `loadError: string | null` state；可用 `templatesRef` 保留上次成功快照供 loadTemplates 读取（避免闭包旧值）。
   - `loadTemplates`：
     - 失败：用纯函数设 templates/loadError（保留 previous）、在线则 destructive toast（文案可用常量或「读取模板失败」），**不要**在失败路径 `setTemplates([])`。
     - 成功：清 loadError，`setTemplates(data)`。
     - `setLoading` 行为保持现有（开始 true、结束 false）。
   - 渲染（打开对话框、非编辑态列表区，约 286–294 行附近）：
     - `loading` → 维持「加载中…」；
     - `loadError && templates.length === 0` → 错误提示（标题用失败文案，**不要**「还没有任务模板」）+ outline/sm 重试（清 loadError 后 `void loadTemplates()`）；
     - `templates.length === 0 && !loadError` → 维持现有空态「还没有任务模板」；
     - `templates.length > 0 && loadError` → 继续显示模板列表，上方 `role="alert"` 行内提示 + outline/sm 重试。
3. **勿做**：不改套用/新建/编辑/删除模板流程、不改 `lib/tasks/templates.ts` 的 normalize/build 逻辑、不改 Dialog 触发器与 compact 行为、不改任务页其它对话框（附件/提醒等）、不改 `globals.css`、不借机重构表单布局。真的空库文案「还没有任务模板」保持不变。

## 执行步骤（按顺序，一步做完再做下一步）
1. `git checkout master && git pull origin master`（osxkeychain 挂起就用 `git -c 'credential.helper=!gh auth git-credential' pull origin master`），确认 HEAD 为 `8a353a7` 或更新；`git checkout -b fix/task-templates-load-honesty`。**提交时只 add 本任务相关业务文件与本 handoff 的 PROGRESS.md**；不要把其它未跟踪的 `docs/handoff/*` 或 stash 外的旧 PROGRESS 塞进业务 PR。
2. 读 `apps/web/components/tasks/task-templates-dialog.tsx` 的 `loadTemplates` 与空态渲染、参考 `lib/lessons/list-load.ts` / `lib/reading/list-load.ts` 与 lessons-list / reading-view 的 loadError UI，逐条核对背景 1–4 是否属实，写进 PROGRESS.md。并 `rg -n "还没有任务模板" apps/web` 确认测试/e2e 依赖（成功空列表行为不变则不受影响）。若与描述不符（例如已被修过），停下写 PROGRESS.md + HANDOFF.md 退出，交给规划方。
3. 按「目标 1–2」做最小修改。
4. 测试（不新装依赖，vitest）：新用例全过；全量 `vitest run` 保持通过（基线 **1963 passed / 2 skipped**，只能多不能少，不能有失败）。
5. 本地验证并把命令与退出码写进 PROGRESS.md（仓库根目录跑）：
   - `corepack pnpm -C apps/web exec tsc --noEmit`
   - `corepack pnpm -C apps/web lint`
   - `corepack pnpm -C apps/web exec vitest run`（记录 passed/skipped）
   - **不要在本地跑 e2e**（会占用 3000 端口上的服务）。
6. 提交 → push → `gh pr create` → 等 CI 五项（verify / db-test / e2e-test / sw-e2e / collab-e2e）全绿 → `gh pr merge --squash --delete-branch`。不 force push、不直推 master。每步追加 PROGRESS.md。CI 失败先看日志判断是否与本改动有关；无关的已知 flake 可 `gh run rerun --failed` 一次。
7. 遇额度/限流/配额报错或额度剩约 3%：写 HANDOFF.md + PROMPT.md 后退出，不要硬撑。

## 完成定义
- PR 已 squash 合并进 master，本地 master 已 pull。
- 任务模板列表请求失败不再显示「还没有任务模板」，有错误提示 + 重试；已有列表在刷新失败时保留并有行内提示；离线不弹 destructive toast。
- 纯函数单测覆盖上述分支；tsc/lint/vitest 全绿；CI 五项全绿。
