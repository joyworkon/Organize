# 任务详情页「标记完成」前置依赖检查失败时不再静默放行

分支 `fix/task-complete-blocker-check-honesty`，基线 master `c8fe1f0`（#369 已合并）。

## 步骤 1：同步与建分支（完成）
- 本地 master 与 origin/master 均为 `c8fe1f0`（首次后台 `git pull` 挂起，停掉后改用
  `git -c credential.helper= fetch origin master` 成功，exit 0；无需更新本地引用）。
- 已建分支 `fix/task-complete-blocker-check-honesty`。

## 步骤 2：现状核对（apps/web/app/(main)/tasks/[id]/page.tsx handleStatusChange，469–507 行）
1. 属实：`handleStatusChange("done")` 先查 `task_dependencies`
   （`.select("depends_on_task_id").eq("task_id", task.id)`），只解构 `data: edges`，
   不检查 `error`；失败时 `edges` 为 null → `depIds` 为空 → 跳过确认直接保存。
2. 属实：有前置时再查 `tasks`（`.select("id, title, status").in("id", depIds)`），
   同样只解构 `data: prereqs`，不检查 `error`；失败时 `prereqs` 为 null → `blocking`
   为空 → 同样无声放行，绕过阻塞关系。
3. 属实：查回的前置任务若少于 `depIds`（被删 / 无权限），`blocking` 只含查得到的那些，
   缺失的按「无阻塞」处理——本轮不改，仅在此记录。
4. 遗留记录：`handleComplete`（509 行）在用户于确认框点「取消」后仍会继续写复盘
   lessons（`await handleStatusChange("done")` 不看取消结果）——已知遗留，本轮不动。

## 下一步
- 步骤 3：在 `apps/web/lib/tasks/dependencies.ts` 末尾新增
  `checkTaskCompletionBlockers(supabase, taskId)`，并改 `page.tsx` 调用它。

## 步骤 3：最小诚实修复（完成）
- `apps/web/lib/tasks/dependencies.ts` 末尾新增 `checkTaskCompletionBlockers(supabase, taskId)`：
  两次查询均完整解构 `{ data, error }` 并分别判断；任一 `error` → `{ status: "error" }`；
  `depIds` 为空时不发第二次查询，直接 `{ status: "ok", blocking: [] }`；成功时只返回
  `status !== "done"` 的前置（`{ id, title }[]`）。已有导出未动。
- `apps/web/app/(main)/tasks/[id]/page.tsx` `handleStatusChange` 改为调用该函数：
  - `status === "error"` → `window.confirm("无法确认前置任务是否已完成（加载失败）。仍要将本任务标记为完成吗？")`，取消即 return；
  - `ok` 且 `blocking` 非空 → 用原有文案确认，取消即 return；
  - 其余路径与原实现完全一致。
- 未动：`saveTask`、`generateNextRecurringTask`、`handleComplete`、`handleOpenNote`、
  `task-dependencies.tsx`、`task-inline-detail.tsx`、`app/(main)/tasks/page.tsx`、
  DB schema/RLS/RPC、`globals.css`。

## 步骤 4：测试（完成）
`apps/web/lib/tasks/dependencies.test.ts` 新增 describe「标记完成前的依赖检查
checkTaskCompletionBlockers」（最小 fake supabase 链式对象），覆盖：
1. 依赖查询 error → `{status:"error"}` 且不发前置任务查询；
2. 前置任务查询 error → `{status:"error"}`；
3. 没有依赖（`[]` 与 `null` 两种 data）→ ok + 空，且不发第二次查询；
4. 有未完成前置 → 只返回未完成的那些；
5. 前置全部完成 → ok + 空。

## 步骤 5：本地验证（完成，退出码）
- `corepack pnpm -C apps/web exec tsc --noEmit` → exit 0
- `corepack pnpm -C apps/web lint` → exit 0（无告警；「next lint is deprecated」为既有提示）
- `corepack pnpm -C apps/web exec vitest run` → exit 0（247 files passed / 1 skipped，
  1886 tests passed / 2 skipped；日志里 jsdom「Not implemented: window.focus」为既有
  notifications 测试噪音，非失败）

## 下一步
- 步骤 6：提交（只 add 代码/测试文件）、push、开 PR、等 CI、squash 合并、同步 master。

## 步骤 6：提交 / PR / 合并（完成，任务收官）
- 提交 `6096595`（只含 `page.tsx` / `dependencies.ts` / `dependencies.test.ts` 三个文件，
  `docs/handoff/*` 保持未跟踪）。
- push：仓库 credential helper 里 osxkeychain 在后台会话挂起，改用一次性
  `git -c 'credential.helper=!gh auth git-credential' push`（exit 0，未改全局配置）。
- PR #370：https://github.com/joyworkon/Organize/pull/370
- CI 五项全绿：verify / db-test / e2e-test / sw-e2e / collab-e2e（无重跑，无 flake）。
- `gh pr merge --squash --delete-branch` → master `b96522c`
  `fix(tasks): don't silently skip prerequisite check on load failure (#370)`，
  本地 master 已 fast-forward 同步，本地/远程特性分支均已删除，`git fetch --prune` 干净。

## 剩余事项（本轮明确不做，留给后续）
- `handleComplete` 取消后仍写复盘 lessons（已知遗留）。
- 查回前置少于 `depIds`（被删/无权限）时按「无阻塞」处理（维持现状）。

