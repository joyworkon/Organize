# 任务依赖面板加载诚实提示 — 进度记录

任务：`components/tasks/task-dependencies.tsx` 任一查询失败时诚实提示（role=alert + 重试）、无假空状态、防旧请求覆盖、切任务清数据。

## 步骤 1：同步 master、建分支 ✅

- `git checkout master && git pull origin master` → 已是最新，HEAD = `1c4791f`（与任务给定的基线一致）。
- 已建分支 `fix/task-dependencies-load-honesty`。

## 步骤 2：现状核对 ✅

逐条核对任务描述的 3 点现状（`apps/web/components/tasks/task-dependencies.tsx`，基线 1c4791f）：

1. **属实**：`load()`（27–41 行）`Promise.all` 并行查 `tasks` 与 `task_dependencies`，解构只取 `data`（`const [{ data: taskData }, { data: dependencyData }]`），从不看 `error`；`setTasks((taskData || []))`、`setDependencies((dependencyData || []))`——任一失败都被当成空数组。
2. **属实**：`view.blockingPrerequisites`（110 行「被 N 项阻塞」徽标）由 `getTaskDependencyView(tasks, dependencies, ...)` 算出，任一失败 → 空数组 → 徽标消失；同时「暂无前置任务 / 暂无后置任务」假空状态出现、下拉无候选。
3. **属实**：`useEffect([task.id])`（43–48 行）切任务调 `load()`，无请求号/作废机制，旧任务慢响应可覆盖新任务数据；`load()` 还在 `addDependency`（82 行）、`removeDependency`（99 行）成功后被调用，重载失败同样整体覆盖为空数组。

组件被两处嵌入（不改它们）：`app/(main)/tasks/[id]/page.tsx`、`components/tasks/task-inline-detail.tsx:389`（DetailSection 折叠区内）。

参考模式：#368 `task-inline-detail.tsx` 的 `loadSeqRef` 自增请求号 + 失败分区 setState + `role="alert"` 错误条 + `Button variant="outline" size="sm"` 重试；纯函数参考 `lib/tasks/task-detail-load.ts`。

## 步骤 3：最小诚实修复 ✅

只改了 2 个源文件：

- `apps/web/lib/tasks/dependencies.ts`：末尾追加纯函数 `failedTaskDependencyLoadSections` / `taskDependencyLoadErrorMessage` + `TaskDependencyLoadSection` 类型（已有导出未动）。
- `apps/web/components/tasks/task-dependencies.tsx`：
  - `load()` 解构完整结果，分别判断 `tasks` / `task_dependencies` 的 `error`；成功部分才 setState，失败部分保留上次成功数据；`dependenciesLoaded` 标记依赖是否成功加载过。
  - `loadSeqRef` 自增请求号丢弃过期响应（含 effect 内自增作废在途请求）；`useEffect([task.id])` 切任务时清空 tasks/dependencies/失败列表/candidateId 并重置 `dependenciesLoaded`。
  - 渲染：`loadFailures` 非空 → 标题行下方 `role="alert"`（`border-destructive/30 bg-destructive/10 text-destructive`）+「重试」`Button variant="outline" size="sm" className="min-h-11 px-2.5 text-xs md:min-h-11"`；`!dependenciesLoaded` 时空状态文案换成「依赖关系暂时无法加载」、下拉与添加按钮 `disabled`。
  - RPC 调用参数、toast、`organize:tasks-changed` 事件、`getTaskDependencyView` / `wouldCreateTaskDependencyCycle` 均未动。
  - 说明：规划里建议的 `tasksLoaded` 最终未引入——目标 1/2 的渲染判断只依赖依赖关系维度，任务列表失败由告警条文案覆盖；留着会是死状态。纯函数双参签名里仍完整区分两路失败。

## 步骤 4：测试 ✅

- 新增 `apps/web/components/tasks/task-dependencies.test.tsx`（deferred 挂起两路查询，参考 task-inline-detail.test.tsx）：(1) 依赖失败出 alert+重试、无假空状态、下拉禁用；(2) 重试成功提示消失+真实依赖+下拉恢复；(3) 移除依赖成功后重载失败不覆盖上次成功数据（第一轮全成功无重试按钮可点，故走 rpc 移除路径触发重载，fake client 加了 `rpc`）；(4) 切任务立即清空；(5) 晚到响应丢弃。
- `apps/web/lib/tasks/dependencies.test.ts` 补 2 个纯函数 describe（失败区块收集顺序 + 三种文案）。

## 步骤 5：本地验证 ✅（仓库根目录）

- `corepack pnpm -C apps/web exec tsc --noEmit` → exit 0
- `corepack pnpm -C apps/web lint` → exit 0（No ESLint warnings or errors）
- `corepack pnpm -C apps/web exec vitest run` → exit 0（247 files passed / 1 skipped；1881 passed / 2 skipped）

## 步骤 6：提交 / PR / CI / 合并 ✅

- 提交 `bc6d0a1`（只 add 4 个代码/测试文件，docs/handoff/* 未跟踪未提交）。
- PR #369：https://github.com/joyworkon/Organize/pull/369
- CI 五项全绿（verify 3m15s / db-test 1m37s / e2e-test 7m13s / sw-e2e 3m46s / collab-e2e 11m39s），一次通过，无重跑。
- `gh pr merge 369 --squash --delete-branch` → master `c8fe1f0`，本地 master 已同步，特性分支已删。

## 完成状态

任务全部完成，无剩余事项。
