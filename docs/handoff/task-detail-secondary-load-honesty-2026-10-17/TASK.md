# 任务：任务详情页次要数据加载失败时诚实提示（规划：五狗；执行：ZCode）

仓库 /Users/k/Documents/ZCode/Organize，基线 master `fa4e45b`（#366 已合并）。只做下面这一件事，不要扩大范围。

## 背景
`docs/design/migration-plan.md` 测试矩阵「data & network」要求：失败可重试、无假空状态。笔记模块的「加载失败诚实提示」已陆续收口（#356–#365）。本轮转到「待办」行的任务详情页 `apps/web/app/(main)/tasks/[id]/page.tsx`。

现状（请先核对）：
- `loadTask()`（约 166–215 行）先查 `tasks` 主记录，再 `Promise.all` 并行查 5 个次要数据：`task_checklists`（子任务）、`task_tags`（标签关联）、`tags`、`task_attachments`（附件）、`task_activities`（动态）。**这 5 个查询只解构 `data`，从不检查 `error`**：任何一个失败（RLS/网络/500）都会被当成空数组，页面显示「没有子任务 / 没有标签 / 没有附件 / 没有动态」，用户以为真的为空。
- 主记录查询失败时显示「加载任务失败」+「返回任务列表」（约 542 行），**没有重试按钮**。

## 目标
1. 次要数据任一失败：主任务照常显示；页面顶部（操作行下方）显示一条 `role="alert"` 的简短提示，列出失败的部分（如「子任务、附件加载失败，显示的内容可能不完整」）+「重试」按钮（重新调用 `loadTask()` 或只重载次要数据，二选一，写进 PROGRESS.md）。失败的那部分**不要用空数组覆盖上一次成功的数据**（首次加载失败时保持初始空值即可，但有提示）。
2. 主记录加载失败页（`error` 分支）加「重试」按钮，点击调 `loadTask()`。「任务不存在」的文案和「返回任务列表」链接不变。
3. 全部成功时渲染与现在完全一致。

## 执行步骤（按顺序，一步做完再做下一步）
1. `git checkout master && git pull origin master`，确认 HEAD 为 `fa4e45b` 或更新；`git checkout -b fix/task-detail-secondary-load-honesty`。
2. 读并核对上面 2 点现状，逐条把「是否属实」写进 `docs/handoff/task-detail-secondary-load-honesty-2026-10-17/PROGRESS.md`。
3. 最小诚实修复：
   a) 新建纯函数 `apps/web/lib/tasks/task-detail-load.ts`：输入 5 个查询结果（各含 `error`），返回失败部分的中文名列表（子任务 / 标签 / 附件 / 动态；`task_tags` 与 `tags` 任一失败都算「标签」，去重），以及一个把列表拼成提示文案的函数。
   b) `page.tsx`：`loadTask` 里用上述函数得到失败列表，存入新 state（如 `secondaryLoadFailures: string[]`）；只对成功的部分 `setChecklists/setTags/setAttachments/setActivities`，失败的部分保留原值。开始加载时清空失败列表。
   c) 渲染：失败列表非空时在操作行下方显示 `role="alert"` 红色简短提示 +「重试」按钮（按钮最小高度 44px，和 #364 子页面区重试按钮的写法保持一致）。主记录 `error` 分支追加「重试」按钮。
   d) 样式优先用现有 Tailwind 类（`text-destructive`、`Button variant="outline" size="sm"`），不改 `globals.css` 已有规则；确需新类只追加。
   e) **勿做**：不改 `saveTask`、子任务勾选/删除、离线队列（`enqueueTaskOp`、回放）、`handleStatusChange` 的依赖查询、附件上传、删除任务、编辑器/描述保存；不改任务列表页 `app/(main)/tasks/page.tsx` 和 `task-inline-detail.tsx`；不改 DB schema/RLS/RPC；不改 `.single()` 的「不存在」判断逻辑。
4. 单测：新建 `apps/web/lib/tasks/task-detail-load.test.ts`，覆盖：全部成功→空列表；单个失败→对应名称；`task_tags` 与 `tags` 同时失败→只出现一次「标签」；多个失败→顺序稳定的拼接文案。如能低成本为 page 加组件测试可加，不强求（在 PROGRESS.md 写明）。
5. 本地验证并记录退出码：`corepack pnpm -C apps/web exec tsc --noEmit`、`corepack pnpm -C apps/web lint`、`corepack pnpm -C apps/web exec vitest run`（在仓库根目录跑）。全部通过才继续。
6. 提交（如 `fix(tasks): surface secondary load failures on task detail page`），只 add 本次代码/测试文件（`docs/handoff/*` 保持未跟踪）；push 分支，`gh pr create`，正文写清问题、改法、测试。等 CI 全绿后 `gh pr merge --squash --delete-branch`，再 `git checkout master && git pull` 同步。CI 失败就看真实日志修；Docker Hub 限流或与改动无关的已知时序 flake 可只重跑该 job 一次，并在 PROGRESS.md 写明判定依据；修不了就停下写交接。

## 禁止
不 force push、不直推 master、不改 3000/3200 端口上的服务、不动 .env、不写密钥、不改 DB schema/RLS、不改任何 RPC SQL、不做画布、不做跨 tab 并发新建。

## 额度与交接（必须遵守）
官方没有「额度降到 3%」的事件钩子，你要自己保证：
- 每完成上面一个步骤，就把进度追加写到 `docs/handoff/task-detail-secondary-load-honesty-2026-10-17/PROGRESS.md`（做了什么、当前分支/提交、下一步）。这样随时断掉下一个 Agent 都能接。
- 若你能查到自己的额度，剩余 ≤5% 时开始准备交接，≤3% 时立即停新工作。
- 一旦遇到额度/限流/配额类报错，立刻停止编码，写 `docs/handoff/task-detail-secondary-load-honesty-2026-10-17/HANDOFF.md`（目标、分支、HEAD、已完成、未完成、验证结果、下一步）和可直接粘贴的 `PROMPT.md`，然后退出。

## 结束汇报（中文）
做了什么、分支/提交/PR 链接、各验证命令结果、是否合并、剩余事项。
