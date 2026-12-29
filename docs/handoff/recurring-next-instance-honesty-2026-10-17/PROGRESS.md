# 重复任务「生成下一次实例」失败诚实提示 — 进度记录

任务：`generateNextRecurringTask` 失败时不再静默；新增 `requestNextRecurringTask` 区分 none/error，两个调用点弹 destructive toast。

## 步骤 1：同步 master、建分支 ✅

- `git checkout master && git pull origin master` → Already up to date，HEAD = `5248c0e`（#372，符合基线要求）
- 分支：`fix/recurring-next-instance-honesty`

## 步骤 2：核对现状 ✅

逐条核对任务描述的 2 点现状，均属实：

1. **`apps/web/lib/tasks/recurring.ts` 不区分失败与无需生成 — 属实**。
   `generateNextRecurringTask`（全文 27 行）在三种情况下都返回 `null`：
   - RPC `error` 非空（第 22 行 `if (error) return null`）
   - RPC 抛异常（第 24–26 行 `catch { return null }`）
   - RPC 正常返回 null（非重复任务 / 已生成过，第 23 行）
   调用方无法区分「本来就不需要生成」与「生成失败」。
2. **两个调用点失败时静默 — 属实**。
   - `app/(main)/tasks/page.tsx:566`（`updateTaskInner` 内）：`const newId = await generateNextRecurringTask(...); if (newId) { toast("已生成下一次重复任务"); dispatch tasks-changed }` — `newId` 为 null 时无任何提示。
   - `app/(main)/tasks/[id]/page.tsx:497`（`handleStatusChange` 内）：同样的 `if (newId)` 模式，失败静默，仍返回 `ok`。

补充发现（不扩大范围，仅记录）：`generateNextRecurringTask` 的调用方除任务点名的三个（today-view / task-hierarchy / notch-panel）外，
还有 `lib/tasks/repository.ts:167` 与 `lib/tasks/task-queue-writer.ts:73`。本轮均不改（旧函数行为保持不变，它们不受影响）。

下一步：按目标 1–4 改 `recurring.ts` + 两个调用点。

## 步骤 3：代码修改 ✅

- `apps/web/lib/tasks/recurring.ts`：
  - 新增 `NextRecurringTaskResult` 类型与 `requestNextRecurringTask(supabase, taskId)`：
    RPC 返回非空 id → `created`；null → `none`；`error` 非空 → `error`（`error.message`，空则「生成下一次重复任务失败」）；
    抛异常 → `error`（Error 且有 message 用之，否则默认提示）。
  - `generateNextRecurringTask` 改为内部调用 `requestNextRecurringTask` 后映射（created→id，其余→null），
    对外签名与行为完全不变、不抛错。
  - 文件头与两个函数注释按目标 4 更新（说明 none/error 区分与包装关系）。
- `apps/web/app/(main)/tasks/page.tsx`（`updateTaskInner`）：改用 `requestNextRecurringTask`；
  `created` 原行为不变；`none` 不提示；`error` 弹 destructive toast
  `任务已完成，但下一次重复任务生成失败`（description 透传 message），不回滚完成状态。
- `apps/web/app/(main)/tasks/[id]/page.tsx`（`handleStatusChange`）：同上；返回值仍按 `ok`，不受影响。
- 未动：today-view / task-hierarchy / notch-panel / repository / task-queue-writer、`batchComplete`、`saveTask`、
  `applyTaskUpdate`、`checkTaskCompletionBlockers`、`complete-task-dialog.tsx`、DB/RPC/CSS/依赖。

## 步骤 4：测试 ✅

`apps/web/lib/tasks/recurring.test.ts` 补 5 个 `requestNextRecurringTask` 用例：
RPC 返回 id → created；返回 null → none；error 有 message → 透传；error 空 message → 默认提示；抛异常 → error 透传。
原有 4 个 `generateNextRecurringTask` 用例保留通过（覆盖 id/null/error/异常 → id/null/null/null）。
单跑该文件 9/9 通过。

组件测试说明：`app/(main)/tasks/page.tsx` 与 `[id]/page.tsx` 目前**没有任何**现成组件测试文件
（已查 `*.test.*`，无匹配），两页依赖 supabase client / router / 全局 store，从零搭建渲染测试超出本轮
「容易补才加」的边界，故不加（判定依据：无现有测试基础设施可沿用）。

## 步骤 5：本地验证 ✅（仓库根目录）

- `corepack pnpm -C apps/web exec tsc --noEmit` → exit 0
- `corepack pnpm -C apps/web lint` → exit 0（No ESLint warnings or errors）
- `corepack pnpm -C apps/web exec vitest run` → exit 0，Test Files 248 passed | 1 skipped，Tests 1905 passed | 2 skipped
  （输出中 `window.focus` Not implemented 为既有 notifications 测试的 jsdom 噪音，非失败）

下一步：提交 → push → PR → CI 绿后 squash 合并 → 同步 master。

## 步骤 6：提交 / PR / 合并 ✅（任务完成）

- 提交 `f7e3d76`（4 文件：recurring.ts + recurring.test.ts + 两个页面），push 正常（未遇 osxkeychain 挂起）。
- PR：https://github.com/joyworkon/Organize/pull/373
- CI 五项全绿一次通过：verify 3m20s / db-test 2m26s / sw-e2e 3m52s / e2e-test 6m59s / collab-e2e 10m7s，无需重跑。
- `gh pr merge 373 --squash --delete-branch` → master `7843f61`；本地 master 已同步到 `7843f61`，
  特性分支本地/远程均已删除（fetch --prune 清掉残留 tracking ref）。

## 剩余事项

无（本轮范围内全部完成）。遗留观察项（不在本轮范围）：`generateNextRecurringTask` 的其余调用方
（today-view / task-hierarchy / notch-panel / repository / task-queue-writer）仍是旧语义（失败静默），
后续可按同样模式各自接 `requestNextRecurringTask`。
