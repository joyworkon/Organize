# 任务：删掉任务仓库里无人调用、仍静默吞掉「下一次重复任务生成失败」的旧 helper `updateTaskStatus`（规划：五狗；执行：ZCode）

仓库 /Users/k/Documents/ZCode/Organize，基线 master `cf43a25`（#379 已合并）。只做下面这一件事，不要扩大范围。

## 背景
已登记遗留（`docs/handoff/task-queue-writer-recurring-next-honesty-2026-10-17/PROGRESS.md` 第 63 行、`docs/handoff/task-hierarchy-recurring-next-honesty-2026-10-17/PROGRESS.md` 第 66 行）：
`apps/web/lib/tasks/repository.ts` 的 `useTaskRepository()` 里还有一个 `updateTaskStatus`（约第 151–178 行），调用旧包装 `generateNextRecurringTask`，把「没有下一次」和「生成失败」混在一起静默吞掉。#373–#377 已把所有真实调用方改成 `requestNextRecurringTask` 并诚实提示失败；规划方核查：`updateTaskStatus` 目前**没有任何调用方**（`task-navigation-menu.tsx`、`sidebar.tsx` 只解构 tasks/lists/createList 等）。`generateNextRecurringTask` 删掉它之后只剩 `recurring.test.ts` 在用。

## 目标
删掉死代码 `updateTaskStatus`，并删掉随之变成无人使用的旧包装 `generateNextRecurringTask`，让仓库里不再存在静默吞掉生成失败的路径。行为不变（本来就没人调用）。

## 执行步骤（按顺序，一步做完再做下一步）
1. `git checkout master && git pull origin master`，确认 HEAD 为 `cf43a25` 或更新；`git checkout -b chore/remove-dead-task-status-helper`。
2. 在 `apps/web` 下用 `rg -n "updateTaskStatus|generateNextRecurringTask" . --glob '!node_modules' --glob '!.next'` 再核对一次调用方，并在仓库根用同样命令查 `apps/desktop`、`packages` 等其它包（如有）。把结果写进 PROGRESS.md。
   - 如果发现**任何非测试代码**在调用 `updateTaskStatus` 或 `generateNextRecurringTask`：不要删，停下来把调用位置写进 PROGRESS.md 和 HANDOFF.md 后退出，交给规划方决定。
3. 修改 `apps/web/lib/tasks/repository.ts`：
   - 删掉 `updateTaskStatus` 整个 `useCallback`（含上方注释「乐观更新任务状态，失败回滚」）；
   - 从 return 对象里删掉 `updateTaskStatus`；
   - 删掉不再使用的 `import { generateNextRecurringTask } ...`；其它 import 若因此变成未使用（lint 会提示）也一并删，用到的保留。
4. 修改 `apps/web/lib/tasks/recurring.ts`：删掉 `generateNextRecurringTask` 函数及文件头注释里描述它的那几行（约第 10 行附近，「兼容旧调用方的包装……」），`requestNextRecurringTask` 及其类型一律不动。
   修改 `apps/web/lib/tasks/recurring.test.ts`：删掉 `generateNextRecurringTask` 的 `describe` 块和 import 里的这个名字；`requestNextRecurringTask` 的测试一律保留不动。
5. 本地验证并把命令和退出码写进 PROGRESS.md（在仓库根目录跑）：
   - `corepack pnpm -C apps/web exec tsc --noEmit`
   - `corepack pnpm -C apps/web lint`
   - `corepack pnpm -C apps/web exec vitest run`（记录 passed/skipped 数；只会比基线 1927 少掉被删的那几个 generateNextRecurringTask 用例，其余不能有失败）
   - **不要在本地跑 e2e**（会占用 3000 端口上的服务）。
6. 提交（如 `chore(tasks): remove unused updateTaskStatus helper and legacy recurring wrapper`），只 add 这三个文件（`docs/handoff/*` 保持未跟踪）；push 分支（若 osxkeychain 挂起，用一次性 `git -c 'credential.helper=!gh auth git-credential' push -u origin <分支>`），`gh pr create`，正文写清：删了什么、为什么（无调用方 + 静默吞错）、调用方核查结果。
   等 CI 五项（verify/db-test/e2e-test/sw-e2e/collab-e2e）全绿后 `gh pr merge --squash --delete-branch`，再 `git checkout master && git pull` 同步。
   - 与改动无关的失败（已知 collab-e2e synced-block flake、Docker Hub 限流等）可重跑该 job 一次，并在 PROGRESS.md 写明判定依据；仍失败就停下写 HANDOFF.md 交给规划方。

## 禁止
不 force push、不直推 master、不改 3000/3200 端口上的服务、不动 .env、不写密钥、不改 DB schema/RLS/RPC SQL、不改其它文件、不改 `requestNextRecurringTask` 行为。

## 额度与交接（必须遵守）
- 每完成一个步骤，就把进度追加写到 `docs/handoff/task-repo-dead-status-helper-2026-10-17/PROGRESS.md`（做了什么、当前分支/提交、下一步）。
- 若你能查到自己的额度，剩余 ≤5% 时开始准备交接，≤3% 时立即停新工作。
- 一旦遇到额度/限流/配额类报错，立刻停止编码，写同目录 `HANDOFF.md`（目标、分支、HEAD、已完成、未完成、验证结果、下一步）和可直接粘贴的 `PROMPT.md`，然后退出。（BigModel 504 Gateway Timeout 是可重试的网络错误，不算额度问题。）

## 结束汇报（中文）
做了什么、分支/提交/PR 链接、各验证命令结果、CI 结果、是否合并、剩余事项。
