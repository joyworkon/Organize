# 任务进度：标记完成前置检查的阻塞规则与依赖面板一致、查不全时不放行

任务：修 `apps/web/lib/tasks/dependencies.ts` 的 `checkTaskCompletionBlockers`。
基线 master `4cbfc17`（#371 已合并）。

## 步骤 1：同步 master、建分支 ✅

- `git checkout master && git pull origin master` → Already up to date，HEAD = `4cbfc17`。
- 分支：`fix/task-complete-blocker-rule-consistency`。

## 步骤 2：现状核对 ✅

逐条核对结论（文件 `apps/web/lib/tasks/dependencies.ts`）：

1. **查不全静默放行 — 属实**。`checkTaskCompletionBlockers` 第二步
   `.from("tasks").select("id, title, status").in("id", depIds)`（原 146–149 行），
   只要 `prereqsError` 为空就只看 `prereqs || []` 查回的行（原 151 行）。查回行数
   少于 depIds（行被并发删除、RLS 不可见等）时，缺失前置被静默当成已完成，直接放行。
2. **阻塞规则不一致 — 属实**。`checkTaskCompletionBlockers` 规则为
   `prereq.status !== "done"`（原 152 行）；`getTaskDependencyView` 的
   `blockingPrerequisites`（32–34 行）为「未完成 且 `!deleted_at` 且非 `cancelled`」；
   `getBlockedTaskIds`（44 行）同为三条件（取反形式：done / cancelled / 已删 均视为清空）。
   前置已放弃或已软删时，面板不阻塞但标记完成确认框会点名它——两处说法不一致。
3. **外键级联 — 属实**。`supabase/migrations/041_task_dependencies.sql` 第 4–5 行：
   `task_id` / `depends_on_task_id` 均 `references public.tasks(id) on delete cascade`。
   正常硬删除时依赖边随之删除，故「边在但任务查不到」本身即不确定状态，应按 error 处理。
4. **页面无需改**。`apps/web/app/(main)/tasks/[id]/page.tsx` 473–477 行已对
   `{ status: "error" }` 弹「无法确认前置任务是否已完成（加载失败）。仍要将本任务标记为完成吗？」。

下一步：按目标 1–4 修改 `dependencies.ts`（select 加 `deleted_at`、抽
`isBlockingPrerequisite` 纯函数共用、depIds 去重 + 查不全返回 error、更新函数头注释）。

## 步骤 3：修改 dependencies.ts ✅

按目标 1–4 完成，只动了 `apps/web/lib/tasks/dependencies.ts`：

1. 新增导出纯函数 `isBlockingPrerequisite(task: Pick<Task, "status" | "deleted_at">)`：
   `status !== "done" && status !== "cancelled" && !deleted_at`。
2. `getTaskDependencyView` 的 `blockingPrerequisites` 改用该函数（行为不变）；
   `checkTaskCompletionBlockers` 的过滤同样改用它。`getBlockedTaskIds` 保持原样——
   它对「任务列表里查不到的前置」按阻塞处理（不在清空集合即阻塞），语义与
   isBlockingPrerequisite 不同，共用会改行为，任务书允许保持原样。
3. `checkTaskCompletionBlockers`：depIds 经 `new Set(...)` 去重；
   第二步 select 改为 `"id, title, status, deleted_at"`；查回后用
   `fetchedIds` 集合核对 depIds 全覆盖，缺任何一个返回 `{ status: "error" }`。
   返回类型 `TaskCompletionBlockersResult` 与页面均未改。
4. 函数头注释更新：阻塞规则与依赖面板一致（共用 `isBlockingPrerequisite`）、
   查不全按 error 处理及原因（外键 on delete cascade，缺行即不确定状态）。

## 步骤 4：测试 ✅

`apps/web/lib/tasks/dependencies.test.ts`（fake 无需改——tasks 的 data 是 unknown，
行里直接带 deleted_at 即可）：

- 新增 `describe("阻塞判定统一规则 isBlockingPrerequisite")` 4 个直接用例
  （todo/in_progress 阻塞；done/cancelled 不阻塞；软删不阻塞；deleted_at 缺省按未删）。
- `checkTaskCompletionBlockers` 块新增 5 个用例：cancelled 不阻塞、软删不阻塞、
  todo+in_progress 未删阻塞并返回 id/title、2 个 depIds 只查回 1 个 → error、
  重复 depId 去重后查回 1 行不误判 error（并断言查询只收到去重后的 id）。
- 原有 10 个用例未改动，全部保持通过；单跑该文件 19 passed。
- `getTaskDependencyView` 原用例不变通过（行为未变，仅内部改用共用函数）。

## 步骤 5：本地验证 ✅（仓库根目录）

- `corepack pnpm -C apps/web exec tsc --noEmit` → 退出码 0
- `corepack pnpm -C apps/web lint` → 退出码 0（No ESLint warnings or errors）
- `corepack pnpm -C apps/web exec vitest run` → 退出码 0
  （Test Files 248 passed | 1 skipped；Tests 1900 passed | 2 skipped；
  日志里的 `Error: Not implemented: window.focus` 是既有 jsdom 噪音，非失败）

下一步：提交两个代码/测试文件 → push 分支 → `gh pr create` → 等 CI 全绿 →
squash 合并 → 同步 master。

## 步骤 6：提交 / PR / CI / 合并 ✅（任务完成）

- 提交 `9451031`（只含 dependencies.ts + dependencies.test.ts 两个文件，
  docs/handoff 保持未跟踪），push 分支 `fix/task-complete-blocker-rule-consistency`。
- PR #372：https://github.com/joyworkon/Organize/pull/372
- CI 五项全绿（一次通过，无重跑）：verify 3m22s / db-test 2m26s / sw-e2e 3m46s /
  e2e-test 7m39s / collab-e2e 11m21s。
- `gh pr merge 372 --squash --delete-branch` → master `5248c0e`，本地 master 已同步，
  特性分支本地/远程均已删除。

## 结论

任务全部完成，无剩余事项。


