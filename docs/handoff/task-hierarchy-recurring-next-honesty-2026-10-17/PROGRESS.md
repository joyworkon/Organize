# PROGRESS — 子任务面板完成重复子任务时，下一次实例生成失败要诚实提示

任务全文见同目录 TASK.md。执行者：ZCode。

## 步骤 1：同步 master、建分支 ✅

- `git pull origin master` → Already up to date，HEAD = `fc81f25f5d7c51f70fc16b96a836874889e03824`（= 基线 fc81f25，#374 已合并）
- 已建分支 `fix/task-hierarchy-recurring-next-honesty`
- 工作区仅 untracked 的 docs/handoff/*，无已跟踪文件改动

## 步骤 2：核对现状（apps/web/components/tasks/task-hierarchy.tsx @ fc81f25）✅

1. **第 15 行 import `generateNextRecurringTask`** — 属实。`import { generateNextRecurringTask } from "@/lib/tasks/recurring";`，且全文件仅 `toggleSubtask` 内一处使用。
2. **toggleSubtask（实际 134–174 行）在 applyTaskUpdate 成功后，`patch.status === "done"` 即 `await generateNextRecurringTask(supabase, child.id);`（169–172 行），返回值丢弃、失败无任何提示，随后 173 行照常派发 `organize:tasks-changed`** — 属实。
3. **已 import `toast`（第 8 行，`@/hooks/use-toast`）；离线分支（`!isOnline()` 148–150 行提前 return）与网络错误入队分支（156–159 行提前 return）都走不到生成下一实例** — 属实。

另核对：`lib/tasks/recurring.ts` 的 `requestNextRecurringTask(supabase, taskId)` 返回
`{ status: "created"; id } | { status: "none" } | { status: "error"; message }`，与 TASK.md 描述一致。
已接入的三个调用方（tasks/page.tsx、tasks/[id]/page.tsx、dashboard/today-view.tsx）error 分支 toast 标题为
「任务已完成，但下一次重复任务生成失败」；本文件按 TASK.md 用「子任务已完成，…」。

下一步：修改 task-hierarchy.tsx。

## 步骤 3：修改 task-hierarchy.tsx ✅

分支 `fix/task-hierarchy-recurring-next-honesty`（基于 fc81f25），改动仅两处：

1. 第 15 行 import：`generateNextRecurringTask` → `requestNextRecurringTask`（文件内仅 toggleSubtask 一处使用，旧 import 删除）。
2. `toggleSubtask` 内完成分支：`await generateNextRecurringTask(...)`（返回值丢弃）改为
   `const next = await requestNextRecurringTask(supabase, child.id);`，
   `next.status === "error"` 时 `toast({ title: "子任务已完成，但下一次重复任务生成失败", description: next.message, variant: "destructive" })`；
   `created` / `none` 不提示（保持原行为）；不回滚完成状态，之后照常派发 `organize:tasks-changed`。
   其余逻辑（离线入队、冲突还原、乐观更新）未动；未改 recurring.ts / notch-panel / repository / task-queue-writer 等其他文件。

## 步骤 4：测试 ✅

- `rg -l "TaskHierarchy|task-hierarchy" apps/web --glob '*.test.*'` 仅命中 `components/tasks/task-inline-detail.test.tsx`，
  其中 `vi.mock("@/components/tasks/task-hierarchy", () => ({ TaskHierarchy: () => null }))` —— 整体 mock 掉了，不是真实渲染，无法沿用。
- 判定：TaskHierarchy 自身依赖少（supabase client / next/navigation / use-toast / icons），真实 `applyTaskUpdate` 与
  `requestNextRecurringTask` 都只走 client 的 `rpc()`，参考 dashboard-hub.test.tsx（#374）的 fake client 模式即可低成本真实渲染，
  故新建 `apps/web/components/tasks/task-hierarchy.test.tsx`，2 个用例：
  1. `complete_recurring_task` RPC 失败 → destructive toast（标题/描述精确断言）且复选框保持勾选（不回滚完成状态）；
  2. `none`（data=null, error=null）→ 不弹 toast。
- 单跑结果：`vitest run components/tasks/task-hierarchy.test.tsx` → 1 file, 2 tests passed（exit 0）。

## 步骤 5：本地验证 ✅（仓库根目录执行）

| 命令 | 退出码 | 结果 |
| --- | --- | --- |
| `corepack pnpm -C apps/web exec tsc --noEmit` | 0 | 首轮报测试文件一个 TS2322（vi.hoisted 里 children 标注 `Record<string,unknown>` 不兼容 Task），改为 `unknown[]` 后通过 |
| `corepack pnpm -C apps/web lint` | 0 | No ESLint warnings or errors |
| `corepack pnpm -C apps/web exec vitest run` | 0 | 249 files passed / 1 skipped；1909 tests passed / 2 skipped（stderr 里的 `Not implemented: window.focus` 是 notifications-click 测试的既有 jsdom 噪音，非失败） |

## 步骤 6：提交 / PR / CI / 合并 ✅（任务完成）

- 提交 `d336481 fix(tasks): surface recurring next-instance failures in subtask panel`（只 add 了 task-hierarchy.tsx + task-hierarchy.test.tsx，docs/handoff/* 保持未跟踪）。
- push 分支 → PR：https://github.com/joyworkon/Organize/pull/375
- CI 五项全绿（无重跑）：verify 2m04s、db-test 1m44s、sw-e2e 4m15s、e2e-test 7m45s、collab-e2e 10m59s。
- `gh pr merge 375 --squash --delete-branch` → master 合并提交 `843a4c8`；远程分支已删（`git ls-remote` 确认 0 heads，fetch --prune 后本地引用清空）。
- 本地已切回 master 并同步到 `843a4c8`。

## 结果摘要

- 改动：`apps/web/components/tasks/task-hierarchy.tsx`（+10/-2）+ 新增 `apps/web/components/tasks/task-hierarchy.test.tsx`（146 行）。
- 未动：recurring.ts、notch-panel.tsx、repository.ts、task-queue-writer.tsx、today-view.tsx、任务工作台/详情页、applyTaskUpdate、DB/RPC/迁移、globals.css、依赖。
- 剩余旧调用方（仍静默，待后续任务）：`components/desktop/notch-panel.tsx`、`lib/tasks/repository.ts`、`lib/tasks/task-queue-writer.ts`。
