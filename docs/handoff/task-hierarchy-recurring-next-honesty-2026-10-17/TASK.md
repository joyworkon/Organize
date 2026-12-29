# 任务：子任务面板完成重复子任务时，下一次实例生成失败要诚实提示（规划：五狗；执行：ZCode）

仓库 /Users/k/Documents/ZCode/Organize，基线 master `fc81f25`（#374 已合并）。只做下面这一件事，不要扩大范围。

## 背景
`docs/design/migration-plan.md` 测试矩阵「data & network」要求：不假装成功、状态配文字。
#373 在 `apps/web/lib/tasks/recurring.ts` 新增 `requestNextRecurringTask(supabase, taskId)`，返回
`{ status: "created"; id } | { status: "none" } | { status: "error"; message }`；任务工作台、任务详情页（#373）和仪表盘今日视图（#374）已接上。
登记的遗留：`task-hierarchy.tsx`、`notch-panel.tsx`、`repository.ts`、`task-queue-writer.ts` 仍用旧的 `generateNextRecurringTask`（失败返回 null，静默）。本轮只处理其中一处：子任务面板 `task-hierarchy.tsx`。

现状（请先核对，文件 `apps/web/components/tasks/task-hierarchy.tsx`）：
1. 第 15 行 `import { generateNextRecurringTask } from "@/lib/tasks/recurring";`。
2. 切换子任务完成状态的处理函数（约第 140–175 行）在 `applyTaskUpdate` 成功后，若 `patch.status === "done"` 就 `await generateNextRecurringTask(supabase, child.id);`，返回值被丢弃；生成失败时**什么都不提示**，然后照常派发 `organize:tasks-changed`。
3. 该文件已 import `toast`（`@/hooks/use-toast`）。离线/网络错误分支会提前 return，不会走到生成下一实例。

## 目标
1. 只改 `task-hierarchy.tsx` 的这一处调用：改用 `requestNextRecurringTask`，import 换成它（文件内不再使用 `generateNextRecurringTask` 就删掉旧 import）。
   - `created`：保持原行为（不新增成功 toast）。
   - `none`：保持原行为（不提示）。
   - `error`：`toast({ title: "子任务已完成，但下一次重复任务生成失败", description: <message>, variant: "destructive" })`。**不回滚完成状态**，之后照常派发 `organize:tasks-changed`。
2. 其他逻辑一律不动（离线入队、冲突还原、乐观更新都不改）。

## 执行步骤（按顺序，一步做完再做下一步）
1. `git checkout master && git pull origin master`（若 osxkeychain 挂起，用 `git -c 'credential.helper=!gh auth git-credential' pull origin master`），确认 HEAD 为 `fc81f25` 或更新；`git checkout -b fix/task-hierarchy-recurring-next-honesty`。
2. 读并核对上面 3 点现状，逐条把「是否属实」写进 `docs/handoff/task-hierarchy-recurring-next-honesty-2026-10-17/PROGRESS.md`。
3. 按「目标」修改 `apps/web/components/tasks/task-hierarchy.tsx`。
   **勿做**：不改 `recurring.ts`、`notch-panel.tsx`、`repository.ts`、`task-queue-writer.ts`、`today-view.tsx`、任务工作台/详情页；不改 `applyTaskUpdate`；不改 DB schema/RLS/RPC/迁移；不改 `globals.css`；不新增依赖。
4. 测试：先查是否已有渲染 `TaskHierarchy` 的组件测试（`rg -l "TaskHierarchy|task-hierarchy" apps/web --glob '*.test.*'`，目前只有 `components/tasks/task-inline-detail.test.tsx` 提到，先看它是真实渲染还是 mock 掉了）。可参考 `components/dashboard/dashboard-hub.test.tsx`（#374 给 client mock 加了 `rpc`、mock 了 `@/hooks/use-toast`）。若能较容易地新建 `components/tasks/task-hierarchy.test.tsx` 或沿用现有测试补用例「勾选完成一个子任务、`complete_recurring_task` RPC 返回 error → 弹 destructive toast 且标题为上述文案」，就加（可同时加 `none` 不弹 toast 的用例）；若需从零搭建大量 mock 才能渲染，就不加，并在 PROGRESS.md 写明依据。
5. 本地验证并记录退出码（仓库根目录跑）：`corepack pnpm -C apps/web exec tsc --noEmit`、`corepack pnpm -C apps/web lint`、`corepack pnpm -C apps/web exec vitest run`。全部通过才继续。
6. 提交（如 `fix(tasks): surface recurring next-instance failures in subtask panel`），只 add 本次代码/测试文件（`docs/handoff/*` 保持未跟踪）；push 分支（osxkeychain 挂起就用 `git -c 'credential.helper=!gh auth git-credential' push -u origin <分支>`，不改全局配置），`gh pr create`，正文写清问题、改法、测试、本轮未改的其他调用方（notch-panel / repository / task-queue-writer）。等 CI 全绿后 `gh pr merge --squash --delete-branch`，再同步 master。CI 失败就看真实日志修；Docker Hub 限流或与改动无关的已知时序 flake（如 collab-e2e 同步块双浏览器）可只重跑该 job 一次，并在 PROGRESS.md 写明判定依据；修不了就停下写交接。

## 禁止
不 force push、不直推 master、不改 3000/3200 端口上的服务、不动 .env、不写密钥、不改 DB schema/RLS、不改任何 RPC SQL、不做画布、不做跨 tab 并发新建。

## 额度与交接（必须遵守）
官方没有「额度降到 3%」的事件钩子，你要自己保证：
- 每完成上面一个步骤，就把进度追加写到 `docs/handoff/task-hierarchy-recurring-next-honesty-2026-10-17/PROGRESS.md`（做了什么、当前分支/提交、下一步）。这样随时断掉下一个 Agent 都能接。
- 若你能查到自己的额度，剩余 ≤5% 时开始准备交接，≤3% 时立即停新工作。
- 一旦遇到额度/限流/配额类报错，立刻停止编码，写 `docs/handoff/task-hierarchy-recurring-next-honesty-2026-10-17/HANDOFF.md`（目标、分支、HEAD、已完成、未完成、验证结果、下一步）和可直接粘贴的 `PROMPT.md`，然后退出。（BigModel 504 这类可重试的网关超时不算额度问题，重试即可。）

## 结束汇报（中文）
做了什么、分支/提交/PR 链接、各验证命令结果、是否合并、剩余事项。
