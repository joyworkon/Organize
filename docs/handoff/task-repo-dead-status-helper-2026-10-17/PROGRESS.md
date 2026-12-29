# PROGRESS — 删除无人调用的 updateTaskStatus 与旧包装 generateNextRecurringTask

（任务由五狗于 2026-10-17 16:05 EDT 派给 ZCode）

## 步骤 1 — 同步 master 并建分支（完成 2026-10-17）
- `git checkout master && git pull origin master`：已最新，HEAD = `cf43a25`（与任务基线一致）。
- 已创建并切换到分支 `chore/remove-dead-task-status-helper`。
- 下一步：步骤 2，rg 全仓核查 `updateTaskStatus|generateNextRecurringTask` 调用方。

## 步骤 2 — 调用方核查（完成 2026-10-17）
- `apps/web` 下 `rg -n "updateTaskStatus|generateNextRecurringTask" . --glob '!node_modules' --glob '!.next'`：
  - `lib/tasks/recurring.test.ts`（import + describe 用例，测试代码）
  - `lib/tasks/recurring.ts:10,50`（头注释 + 函数定义）
  - `lib/tasks/repository.ts:12`（import）、`:152`（updateTaskStatus 定义）、`:167`（内部调用 generateNextRecurringTask）、`:264`（return 导出）
- 仓库根对 `apps/collab-server`、`desktop`、`packages`、`mobile`、`supabase` 同样搜索：零匹配（rg exit=1）。注：`apps/desktop` 路径不存在，桌面壳在根级 `desktop/`。
- 结论：**没有非测试代码调用 `updateTaskStatus` 或 `generateNextRecurringTask`**，符合删除条件。
- 下一步：步骤 3，修改 `apps/web/lib/tasks/repository.ts`。

## 步骤 3+4 — 代码修改（完成 2026-10-17，分支 chore/remove-dead-task-status-helper，未提交）
- `apps/web/lib/tasks/repository.ts`：删除 `updateTaskStatus` 整个 useCallback（含注释「乐观更新任务状态，失败回滚」）、return 对象中的 `updateTaskStatus`、`import { generateNextRecurringTask }`。其余 import（toast/Task 等）在别处仍使用，保留。
- `apps/web/lib/tasks/recurring.ts`：删除 `generateNextRecurringTask` 函数及文件头注释中「generateNextRecurringTask 是兼容旧调用方的包装……」两行；`requestNextRecurringTask` 及类型未动。
- `apps/web/lib/tasks/recurring.test.ts`：删除 `generateNextRecurringTask` 的 describe 块（4 个用例）及 import 中的名字；`requestNextRecurringTask` 的 5 个用例原样保留。
- 复查 `rg "updateTaskStatus|generateNextRecurringTask" apps/web`：零匹配。diff 统计：3 files changed, 3 insertions(+), 75 deletions(-)。
- 下一步：步骤 5，本地 tsc / lint / vitest 验证。

## 步骤 5 — 本地验证（完成 2026-10-17）
在仓库根目录执行：
- `corepack pnpm -C apps/web exec tsc --noEmit` → exit 0
- `corepack pnpm -C apps/web lint` → exit 0（No ESLint warnings or errors）
- `corepack pnpm -C apps/web exec vitest run` → exit 0；Test Files 251 passed | 1 skipped (252)，Tests **1923 passed | 2 skipped (1925)**。基线 1927 passed，减少 4 = 被删的 4 个 generateNextRecurringTask 用例，无其它失败。输出末尾 `window.focus Not implemented` 为 notifications 测试的 jsdom 既有噪音，非失败。
- 未跑本地 e2e（任务要求）。
- 下一步：步骤 6，提交 → push → PR → 等 CI。

## 步骤 6 — 提交 / push / PR（进行中 2026-10-17）
- 提交 `d8fa282`（只含三个目标文件，3 insertions / 75 deletions），push 分支成功（osxkeychain 未挂起，直接 push）。
- PR：https://github.com/joyworkon/Organize/pull/380（正文含删除内容、原因、调用方核查与本地验证结果）。gh 的「35 uncommitted changes」警告即未跟踪的 docs/handoff/* 目录，按任务要求保持未跟踪。
- 下一步：等 CI 五项（verify/db-test/e2e-test/sw-e2e/collab-e2e）全绿后 squash 合并，再同步 master。

## 步骤 6 — CI 与合并（完成 2026-10-17）
- CI 五项全绿，均一次通过、无重跑：verify 3m40s / db-test 2m26s / e2e-test 8m23s / sw-e2e 4m20s / collab-e2e 11m10s（无 synced-block flake，无 Docker Hub 限流）。
- `gh pr merge 380 --squash --delete-branch` 完成；本地与远程特性分支均已删除。
- master 已同步：HEAD = `6222865`（chore(tasks): remove unused updateTaskStatus helper and legacy recurring wrapper (#380)），父提交 `cf43a25`。工作区无残留跟踪改动。

## 任务完成汇总（2026-10-17）
- 删除死代码 `updateTaskStatus`（useTaskRepository 内，含 return 导出与 import）与旧包装 `generateNextRecurringTask`（含头注释两行、4 个测试用例），`requestNextRecurringTask` 未动。
- 调用方核查（删除前）：`apps/web` 内无任何非测试调用方；collab-server / desktop / packages / mobile / supabase 零匹配。
- 验证：tsc exit 0；lint exit 0；vitest 1923 passed / 2 skipped（基线 1927 passed，-4 恰为被删用例数）。
- PR #380 已合并（squash），无剩余事项。
