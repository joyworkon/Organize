# 任务：任务详情页「标记完成」前置依赖检查失败时不再静默放行（规划：五狗；执行：ZCode）

仓库 /Users/k/Documents/ZCode/Organize，基线 master `c8fe1f0`（#369 已合并）。只做下面这一件事，不要扩大范围。

## 背景
`docs/design/migration-plan.md` 测试矩阵「data & network」要求：失败可重试、无假空状态、状态配文字。#367/#368/#369 已修好任务详情页、任务工作台侧栏、依赖面板的加载诚实性。任务详情页 `apps/web/app/(main)/tasks/[id]/page.tsx` 的 `handleStatusChange`（约 469–507 行）在把任务标记为「完成」前会检查前置依赖，但这个检查**完全不看查询错误**。本轮只修这一处。

现状（请先核对）：
- `handleStatusChange("done")` 先查 `task_dependencies`（`.select("depends_on_task_id").eq("task_id", task.id)`），**只解构 `data: edges`，不检查 `error`**；失败时 `edges` 为 null → `depIds` 为空 → 直接跳过确认，任务被无声标记为完成，绕过了阻塞关系。
- 有前置时再查 `tasks`（`.select("id, title, status").in("id", depIds)`），**同样不检查 `error`**；失败时 `prereqs` 为 null → `blocking` 为空 → 同样无声放行。
- 另外：查回来的前置任务若少于 `depIds`（例如被删除或无权限），当前逻辑按「没有阻塞」处理——本轮**不改**这一点，只记录在 PROGRESS.md 里。

## 目标
1. 任一前置检查查询失败时：**不能无声放行**。弹出 `window.confirm`，文案如「无法确认前置任务是否已完成（加载失败）。仍要将本任务标记为完成吗？」；用户取消就 `return`（不保存、不生成重复任务）；用户确认才继续保存。
2. 两项查询都成功时，行为与现在**完全一致**（有未完成前置时用原文案确认；没有就直接保存）。
3. 把检查逻辑提取成纯异步函数放进 `apps/web/lib/tasks/dependencies.ts` 末尾，例如 `checkTaskCompletionBlockers(supabase, taskId)`，返回可区分的结果：`{ status: "ok", blocking: { id, title }[] }` 或 `{ status: "error" }`；页面只负责按结果弹确认。不改该文件已有导出的行为。

## 执行步骤（按顺序，一步做完再做下一步）
1. `git checkout master && git pull origin master`，确认 HEAD 为 `c8fe1f0` 或更新；`git checkout -b fix/task-complete-blocker-check-honesty`。
2. 读并核对上面 3 点现状，逐条把「是否属实」写进 `docs/handoff/task-complete-blocker-check-honesty-2026-10-17/PROGRESS.md`。
3. 最小诚实修复：
   a) 在 `lib/tasks/dependencies.ts` 末尾新增 `checkTaskCompletionBlockers`（解构完整结果对象，分别判断两次查询的 `error`；`depIds` 为空时不发第二次查询，直接返回 ok + 空数组）。
   b) `page.tsx` 的 `handleStatusChange` 改为调用它：`status === "error"` 按目标 1 确认；`ok` 且 `blocking` 非空时用**原有文案**确认。
   c) **勿做**：不改 `saveTask`、`generateNextRecurringTask`、`handleComplete`（它在取消后仍会写复盘，这是已知遗留，本轮不动，只在 PROGRESS.md 记一笔）、`handleOpenNote`、依赖面板 `task-dependencies.tsx`、`task-inline-detail.tsx`、`app/(main)/tasks/page.tsx`；不改 DB schema/RLS/RPC；不改 `globals.css`。
4. 测试：在 `lib/tasks/dependencies.test.ts` 补用例（用最小 fake supabase 链式对象），至少覆盖：(1) 依赖查询返回 error → `{status:"error"}`；(2) 前置任务查询返回 error → `{status:"error"}`；(3) 没有依赖 → ok + 空且不发第二次查询；(4) 有未完成前置 → 只返回未完成的那些；(5) 前置全部完成 → ok + 空。
5. 本地验证并记录退出码（仓库根目录跑）：`corepack pnpm -C apps/web exec tsc --noEmit`、`corepack pnpm -C apps/web lint`、`corepack pnpm -C apps/web exec vitest run`。全部通过才继续。
6. 提交（如 `fix(tasks): don't silently skip prerequisite check on load failure`），只 add 本次代码/测试文件（`docs/handoff/*` 保持未跟踪）；push 分支，`gh pr create`，正文写清问题、改法、测试。等 CI 全绿后 `gh pr merge --squash --delete-branch`，再 `git checkout master && git pull` 同步。CI 失败就看真实日志修；Docker Hub 限流或与改动无关的已知时序 flake（如 collab-e2e 同步块双浏览器）可只重跑该 job 一次，并在 PROGRESS.md 写明判定依据；修不了就停下写交接。

## 禁止
不 force push、不直推 master、不改 3000/3200 端口上的服务、不动 .env、不写密钥、不改 DB schema/RLS、不改任何 RPC SQL、不做画布、不做跨 tab 并发新建。

## 额度与交接（必须遵守）
官方没有「额度降到 3%」的事件钩子，你要自己保证：
- 每完成上面一个步骤，就把进度追加写到 `docs/handoff/task-complete-blocker-check-honesty-2026-10-17/PROGRESS.md`（做了什么、当前分支/提交、下一步）。这样随时断掉下一个 Agent 都能接。
- 若你能查到自己的额度，剩余 ≤5% 时开始准备交接，≤3% 时立即停新工作。
- 一旦遇到额度/限流/配额类报错，立刻停止编码，写 `docs/handoff/task-complete-blocker-check-honesty-2026-10-17/HANDOFF.md`（目标、分支、HEAD、已完成、未完成、验证结果、下一步）和可直接粘贴的 `PROMPT.md`，然后退出。

## 结束汇报（中文）
做了什么、分支/提交/PR 链接、各验证命令结果、是否合并、剩余事项。
