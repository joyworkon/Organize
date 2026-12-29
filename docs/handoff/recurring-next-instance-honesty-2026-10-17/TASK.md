# 任务：重复任务「生成下一次实例」失败时诚实提示，不再当成「非重复任务」（规划：五狗；执行：ZCode）

仓库 /Users/k/Documents/ZCode/Organize，基线 master `5248c0e`（#372 已合并）。只做下面这一件事，不要扩大范围。

## 背景
`docs/design/migration-plan.md` 测试矩阵「data & network」要求：不假装成功、状态配文字。

现状（请先核对，文件 `apps/web/lib/tasks/recurring.ts`）：
1. `generateNextRecurringTask(supabase, taskId)` 调 RPC `complete_recurring_task`，**RPC 报错（`error` 非空）或抛异常时都返回 `null`**；而 RPC 正常时「非重复任务 / 已生成过」也返回 `null`。调用方因此分不清「本来就不需要生成」和「生成失败」。
2. 任务工作台 `apps/web/app/(main)/tasks/page.tsx`（约第 566 行 `updateTaskInner` 里）与任务详情页 `apps/web/app/(main)/tasks/[id]/page.tsx`（约第 497 行 `handleStatusChange` 里）都只在拿到 id 时提示「已生成下一次重复任务」；生成失败时**什么都不说**，用户以为重复任务正常续上了，实际下一次实例没有生成。

## 目标
1. 在 `apps/web/lib/tasks/recurring.ts` 新增 `requestNextRecurringTask(supabase, taskId): Promise<NextRecurringTaskResult>`，返回类型：
   `{ status: "created"; id: string } | { status: "none" } | { status: "error"; message: string }`
   - RPC 返回非空 id → `created`；返回 null/undefined → `none`；`error` 非空 → `error`（message 用 `error.message`，没有就用「生成下一次重复任务失败」）；抛异常 → `error`（同理取 message）。
2. 原 `generateNextRecurringTask` **保留且对外行为完全不变**（仍返回 `string | null`、不抛错），改为内部调用 `requestNextRecurringTask` 后映射（created→id，其余→null）。它的其他调用方（`components/dashboard/today-view.tsx`、`components/tasks/task-hierarchy.tsx`、`components/desktop/notch/notch-panel.tsx`）本轮**不改**。
3. 只改两个调用点，改用 `requestNextRecurringTask`：
   - `created`：保持原行为（toast「已生成下一次重复任务」+ 派发 `organize:tasks-changed`）。
   - `none`：保持原行为（什么都不提示）。
   - `error`：toast `{ title: "任务已完成，但下一次重复任务生成失败", description: <message>, variant: "destructive" }`。**不回滚完成状态**，不改返回值（详情页 `handleStatusChange` 仍按 `ok` 返回）。
4. 更新 `recurring.ts` 文件头与函数注释：说明 `requestNextRecurringTask` 区分 none 与 error；`generateNextRecurringTask` 是兼容旧调用方的包装。

## 执行步骤（按顺序，一步做完再做下一步）
1. `git checkout master && git pull origin master`（若 osxkeychain 挂起，用 `git -c 'credential.helper=!gh auth git-credential' pull origin master`），确认 HEAD 为 `5248c0e` 或更新；`git checkout -b fix/recurring-next-instance-honesty`。
2. 读并核对上面 2 点现状，逐条把「是否属实」写进 `docs/handoff/recurring-next-instance-honesty-2026-10-17/PROGRESS.md`。
3. 按「目标 1–4」修改 `apps/web/lib/tasks/recurring.ts`、`apps/web/app/(main)/tasks/page.tsx`、`apps/web/app/(main)/tasks/[id]/page.tsx`。
   **勿做**：不改 today-view / task-hierarchy / notch-panel；不改 `batchComplete`（批量完成本来就不生成，见其注释）；不改 `saveTask`、`applyTaskUpdate`、`checkTaskCompletionBlockers`、`complete-task-dialog.tsx`；不改 DB schema/RLS/RPC/迁移；不改 `globals.css`；不新增依赖。
4. 测试：在 `apps/web/lib/tasks/recurring.test.ts` 沿用现有写法补用例，至少覆盖 `requestNextRecurringTask`：(1) RPC 返回 id → created；(2) 返回 null → none；(3) 返回 error（有 message）→ error 且 message 透传；(4) RPC 抛异常 → error；(5) `generateNextRecurringTask` 在上述 4 种情况下仍分别返回 id / null / null / null。已有用例全部保持通过。若工作台或详情页已有相关组件测试且容易补，可加一个「生成失败时弹 destructive toast」用例；不容易就不加，在 PROGRESS.md 说明。
5. 本地验证并记录退出码（仓库根目录跑）：`corepack pnpm -C apps/web exec tsc --noEmit`、`corepack pnpm -C apps/web lint`、`corepack pnpm -C apps/web exec vitest run`。全部通过才继续。
6. 提交（如 `fix(tasks): surface recurring next-instance generation failures`），只 add 本次代码/测试文件（`docs/handoff/*` 保持未跟踪）；push 分支（osxkeychain 挂起就用 `git -c 'credential.helper=!gh auth git-credential' push -u origin <分支>`，不改全局配置），`gh pr create`，正文写清问题、改法、测试、本轮未改的其他调用方。等 CI 全绿后 `gh pr merge --squash --delete-branch`，再同步 master。CI 失败就看真实日志修；Docker Hub 限流或与改动无关的已知时序 flake（如 collab-e2e 同步块双浏览器）可只重跑该 job 一次，并在 PROGRESS.md 写明判定依据；修不了就停下写交接。

## 禁止
不 force push、不直推 master、不改 3000/3200 端口上的服务、不动 .env、不写密钥、不改 DB schema/RLS、不改任何 RPC SQL、不做画布、不做跨 tab 并发新建。

## 额度与交接（必须遵守）
官方没有「额度降到 3%」的事件钩子，你要自己保证：
- 每完成上面一个步骤，就把进度追加写到 `docs/handoff/recurring-next-instance-honesty-2026-10-17/PROGRESS.md`（做了什么、当前分支/提交、下一步）。这样随时断掉下一个 Agent 都能接。
- 若你能查到自己的额度，剩余 ≤5% 时开始准备交接，≤3% 时立即停新工作。
- 一旦遇到额度/限流/配额类报错，立刻停止编码，写 `docs/handoff/recurring-next-instance-honesty-2026-10-17/HANDOFF.md`（目标、分支、HEAD、已完成、未完成、验证结果、下一步）和可直接粘贴的 `PROMPT.md`，然后退出。（BigModel 504 这类可重试的网关超时不算额度问题，重试即可。）

## 结束汇报（中文）
做了什么、分支/提交/PR 链接、各验证命令结果、是否合并、剩余事项。
