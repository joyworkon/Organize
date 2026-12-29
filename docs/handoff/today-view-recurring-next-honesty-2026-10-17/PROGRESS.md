# PROGRESS — 今日视图重复任务下一次实例生成失败诚实提示

## 2026-10-17 步骤 1 完成：分支准备

- `git pull origin master`：Already up to date，HEAD = `7843f61`（#373 已合并，与任务基线一致）。
- 已创建并切换到分支 `fix/today-view-recurring-next-honesty`。
- 下一步：核对 today-view.tsx 现状。

## 2026-10-17 步骤 2 完成：现状核对（`apps/web/components/dashboard/today-view.tsx`，基于 7843f61）

1. **属实**。`handleToggleTaskStatus` 定义于第 294 行；第 309–312 行：
   ```tsx
   if (result.status === "applied" && status === "done") {
     const newId = await generateNextRecurringTask(supabase, taskId);
     if (newId) window.dispatchEvent(new CustomEvent("organize:tasks-changed"));
   }
   ```
   import 在第 8 行：`import { generateNextRecurringTask } from "@/lib/tasks/recurring";`。
   生成失败（返回 null）时无任何提示——确认存在「静默失败」问题。
2. **属实**。第 13 行已有 `import { toast } from "@/hooks/use-toast";`，文件内 `toast` 已被多处使用（第 303/305/307/318/351/366/369 行）。

另核对 `apps/web/lib/tasks/recurring.ts`（#373 引入）：
- `requestNextRecurringTask(supabase, taskId)` 返回 `{ status: "created"; id } | { status: "none" } | { status: "error"; message }`，与任务描述一致。
- 旧函数 `generateNextRecurringTask` 是新函数的兼容包装（created→id，none/error→null），仅此文件一处使用旧函数（today-view.tsx 第 8 行 import、第 310 行调用，文件内无其他使用）。

- 下一步：按目标修改 today-view.tsx。

## 2026-10-17 步骤 3 完成：修改 today-view.tsx

- 第 8 行 import 换为 `requestNextRecurringTask`（文件内旧函数已无残留，grep 确认）。
- 第 309–317 行改为三分支处理：`created` → 派发 `organize:tasks-changed`（不新增成功 toast，与任务要求一致）；`none` → 无动作；`error` → `toast({ title: "任务已完成，但下一次重复任务生成失败", description: next.message, variant: "destructive" })`，与 tasks/page.tsx #373 的写法保持一致（仅少了工作台那边的成功 toast）。不回滚完成状态，后续 `setJustCreatedTasks` / `loadData()` 原样执行。
- 其他逻辑未动；未改 recurring.ts 等任何其他文件。
- 下一步：评估并补组件测试。

## 2026-10-17 步骤 4 评估：测试方案

- `rg -l "TodayView|today-view" apps/web --glob '*.test.*'` 无结果——没有直接渲染 TodayView 的测试，但 `components/dashboard/dashboard-hub.test.tsx` 以真实组件树渲染 DashboardHub（默认视图即 TodayView），已有完整 supabase client mock（from/auth）、fetch stub、next/navigation/link mock。
- 断言方式：现有测试模式是 `vi.mock("@/hooks/use-toast", () => ({ toast: mocks.toast }))`（dashboard-capture.test.tsx 同款）；toast 调用直接断言 mock。
- `applyTaskUpdate` 走 `supabase.rpc("update_task_atomic")`、`requestNextRecurringTask` 走 `supabase.rpc("complete_recurring_task")`——只需给现有 client mock 增加 `rpc` 方法（jsdom 24 已验证有 `crypto.randomUUID`）。
- 结论：**可沿用现有 mock 较容易地补测试**，在 dashboard-hub.test.tsx 新增 describe 块，两个用例（error → destructive toast；none → 不弹 toast）。

## 2026-10-17 步骤 4 完成：测试已补并通过

改动（均在 `apps/web/components/dashboard/dashboard-hub.test.tsx`）：
- hoisted mocks 增加 `recurringRpc: { data, error }`（控制 `complete_recurring_task` RPC 返回）与 `toast: vi.fn()`。
- client mock 增加 `rpc(name)`：`update_task_atomic` → `{ status: "applied", sync_version: 2 }`；`complete_recurring_task` → `mocks.recurringRpc`；其余 RPC 报 Unexpected。
- 新增 `vi.mock("@/hooks/use-toast", () => ({ toast: mocks.toast }))`（树内组件均只 import toast，已核对）。
- beforeEach 重置 `mocks.recurringRpc`。
- 新增 describe "Today recurring next-instance honesty" 两个用例：error 时断言 destructive toast（标题「任务已完成，但下一次重复任务生成失败」+ description "boom"）；none 时断言 `toast` 未被调用。

单文件运行结果：`vitest run components/dashboard/dashboard-hub.test.tsx` → 1 file passed, 16 tests passed（原 14 + 新 2）。

- 下一步：全量 tsc / lint / vitest 验证。

## 2026-10-17 步骤 5 完成：本地全量验证（仓库根目录执行，退出码均为 0）

- `corepack pnpm -C apps/web exec tsc --noEmit` → exit 0
- `corepack pnpm -C apps/web lint` → exit 0（No ESLint warnings or errors）
- `corepack pnpm -C apps/web exec vitest run` → exit 0；248 files passed | 1 skipped，1907 tests passed | 2 skipped（输出里的 jsdom `window.focus` Not implemented 为既有 notifications 测试噪音，不影响结果）

- 下一步：提交代码/测试文件（docs/handoff 保持未跟踪）→ push → 开 PR → 等 CI → squash 合并。

## 2026-10-17 步骤 6 进行中：PR 已开，等 CI

- 提交 `8f3fdba`（fix(dashboard): surface recurring next-instance failures in today view），只含 today-view.tsx + dashboard-hub.test.tsx 两个文件；docs/handoff 保持未跟踪。
- 分支已 push，PR：https://github.com/joyworkon/Organize/pull/374
- 下一步：等 CI 全绿后 `gh pr merge --squash --delete-branch`，再同步 master。

## 2026-10-17 任务完成

- CI 五项全绿：verify / db-test / e2e-test / sw-e2e / collab-e2e（一次通过，无重跑）。
- PR #374 已 squash 合并为 master `fc81f25`，本地与远程特性分支均已删除（`git ls-remote` 确认）。
- 本地 master 已同步到 `fc81f25`，工作区干净（仅剩既有的未跟踪 docs/handoff 目录，符合要求）。
- 全部步骤（1–6）完成，无遗留事项。

