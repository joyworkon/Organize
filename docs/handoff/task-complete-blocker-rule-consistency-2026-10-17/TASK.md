# 任务：「标记完成」前置检查的阻塞规则与依赖面板一致、查不全时不放行（规划：五狗；执行：ZCode）

仓库 /Users/k/Documents/ZCode/Organize，基线 master `4cbfc17`（#371 已合并）。只做下面这一件事，不要扩大范围。

## 背景
`docs/design/migration-plan.md` 测试矩阵「data & network」要求：不假装成功、状态配文字。#370 把任务详情页标记完成前的前置检查抽成了 `apps/web/lib/tasks/dependencies.ts` 里的 `checkTaskCompletionBlockers`，并登记了一个遗留：**查回来的前置任务少于 depIds 时按「无阻塞」处理**。本轮只修这个函数。

现状（请先核对，文件 `apps/web/lib/tasks/dependencies.ts`）：
1. `checkTaskCompletionBlockers` 第二步 `.from("tasks").select("id, title, status").in("id", depIds)`，只要不报错，就只看查回来的行。若查回的行数少于去重后的 depIds（行被并发删除、RLS 不可见等），缺失的前置被**静默当成已完成**，直接放行。注：`task_dependencies` 两个外键都是 `on delete cascade`，正常硬删除时依赖边会一起删掉，所以「边还在但任务查不到」本身就是不确定状态。
2. 它的阻塞规则是 `status !== "done"`；而同文件 `getTaskDependencyView` 的 `blockingPrerequisites`（依赖面板、`getBlockedTaskIds` 同理）规则是「未完成 且 未软删除（`deleted_at` 为空）且 未放弃（`status !== "cancelled"`）」。结果：前置已放弃或已软删除时，面板显示不阻塞，但标记完成时确认框却点名它为「尚未完成」——两处说法不一致，还会点名用户看不到的已删任务。

## 目标
1. 第二步查询改为 `select("id, title, status, deleted_at")`。
2. 阻塞判定与 `getTaskDependencyView` 完全一致：`status !== "done" && status !== "cancelled" && !deleted_at` 才算阻塞。最好抽一个小的纯函数（例如 `isBlockingPrerequisite(task: Pick<Task, "status" | "deleted_at">)`）供 `getTaskDependencyView`、`getBlockedTaskIds`、`checkTaskCompletionBlockers` 共用；如果共用会改动 `getBlockedTaskIds` 的签名或行为，就只让 `getTaskDependencyView` 与 `checkTaskCompletionBlockers` 共用，`getBlockedTaskIds` 保持原样。
3. 查不全：把 depIds 去重；若查回的 id 集合未覆盖全部 depIds（有任何 depId 查不到），返回 `{ status: "error" }`（页面已有的处理是弹「无法确认前置任务是否已完成（加载失败）。仍要将本任务标记为完成吗？」让用户决定，不静默放行）。返回类型 `TaskCompletionBlockersResult` 不变，页面 `apps/web/app/(main)/tasks/[id]/page.tsx` **不需要改**。
4. 函数上方注释同步更新：说明阻塞规则与依赖面板一致、查不全按 error 处理及原因（外键级联删除，缺行即不确定）。

## 执行步骤（按顺序，一步做完再做下一步）
1. `git checkout master && git pull origin master`（若 osxkeychain 挂起，用 `git -c 'credential.helper=!gh auth git-credential' pull origin master`），确认 HEAD 为 `4cbfc17` 或更新；`git checkout -b fix/task-complete-blocker-rule-consistency`。
2. 读并核对上面 2 点现状（含外键 cascade：`supabase/migrations/041_task_dependencies.sql`），逐条把「是否属实」写进 `docs/handoff/task-complete-blocker-rule-consistency-2026-10-17/PROGRESS.md`。
3. 按「目标 1–4」修改 `apps/web/lib/tasks/dependencies.ts`。
   **勿做**：不改任务详情页 `page.tsx`（含确认框文案）、`complete-task-dialog.tsx`、`task-dependencies.tsx`、`task-inline-detail.tsx`、`app/(main)/tasks/page.tsx`、`saveTask`、`generateNextRecurringTask`；不改 DB schema/RLS/RPC/迁移；不改 `globals.css`；不新增依赖。
4. 测试：在 `apps/web/lib/tasks/dependencies.test.ts` 现有 `describe("标记完成前的依赖检查 checkTaskCompletionBlockers")` 里沿用已有的 `fakeSupabase` 写法补用例（必要时让 fake 支持返回 deleted_at 字段），至少覆盖：(1) 前置为 `cancelled` → 不阻塞；(2) 前置 `deleted_at` 非空 → 不阻塞；(3) 前置 `todo`/`in_progress` 且未删 → 阻塞，返回 id/title；(4) depIds 有 2 个、只查回 1 个 → `{ status: "error" }`；(5) depIds 有重复 id、查回该 1 行 → 不误判为 error；(6) 已有用例全部保持通过。若抽了 `isBlockingPrerequisite`，给它补 3–4 个直接用例，并确认 `getTaskDependencyView` 原有用例不变通过。
5. 本地验证并记录退出码（仓库根目录跑）：`corepack pnpm -C apps/web exec tsc --noEmit`、`corepack pnpm -C apps/web lint`、`corepack pnpm -C apps/web exec vitest run`。全部通过才继续。
6. 提交（如 `fix(tasks): align completion blocker check with dependency panel rules`），只 add 本次代码/测试文件（`docs/handoff/*` 保持未跟踪）；push 分支（osxkeychain 挂起就用 `git -c 'credential.helper=!gh auth git-credential' push -u origin <分支>`，不改全局配置），`gh pr create`，正文写清问题、改法、测试。等 CI 全绿后 `gh pr merge --squash --delete-branch`，再同步 master。CI 失败就看真实日志修；Docker Hub 限流或与改动无关的已知时序 flake（如 collab-e2e 同步块双浏览器）可只重跑该 job 一次，并在 PROGRESS.md 写明判定依据；修不了就停下写交接。

## 禁止
不 force push、不直推 master、不改 3000/3200 端口上的服务、不动 .env、不写密钥、不改 DB schema/RLS、不改任何 RPC SQL、不做画布、不做跨 tab 并发新建。

## 额度与交接（必须遵守）
官方没有「额度降到 3%」的事件钩子，你要自己保证：
- 每完成上面一个步骤，就把进度追加写到 `docs/handoff/task-complete-blocker-rule-consistency-2026-10-17/PROGRESS.md`（做了什么、当前分支/提交、下一步）。这样随时断掉下一个 Agent 都能接。
- 若你能查到自己的额度，剩余 ≤5% 时开始准备交接，≤3% 时立即停新工作。
- 一旦遇到额度/限流/配额类报错，立刻停止编码，写 `docs/handoff/task-complete-blocker-rule-consistency-2026-10-17/HANDOFF.md`（目标、分支、HEAD、已完成、未完成、验证结果、下一步）和可直接粘贴的 `PROMPT.md`，然后退出。（BigModel 504 这类可重试的网关超时不算额度问题，重试即可。）

## 结束汇报（中文）
做了什么、分支/提交/PR 链接、各验证命令结果、是否合并、剩余事项。
