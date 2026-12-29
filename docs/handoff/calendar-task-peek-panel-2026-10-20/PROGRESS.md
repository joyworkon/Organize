# 日历内就地查看/编辑任务 — 勘察

分支：`feat/calendar-task-peek-panel`（基于 `3d41dc6`，#473）。本文件只留本地，不提交。

## 点击离开日历

`apps/web/app/(main)/tasks/calendar/page.tsx` 把 `onTaskClick` 写成 `router.push(/tasks/${id})`。月视图条、周/日时间块、全天条、手机议程都走这个回调。年视图没有任务入口，只有钻进月/日。

拖拽改期 `rescheduleTask` 和拉伸/时间编辑 `updateTaskSchedule` 直接 `supabase.from("tasks").update(...)`，不带 `sync_version`。

## 列表页已有的更新路径

`apps/web/app/(main)/tasks/page.tsx`：

- `?task=` 用 `router.replace` 写入，并保留其它查询参数（同时会删掉历史 `view`）。
- 桌面：列表 `flex-1`，`TaskInlineDetail` 在右侧 `lg:w-[34.5vw]`，列表变窄。小于 `lg` 时列表 `hidden`，详情占满。
- `updateTaskInner` / `updateTask`：乐观更新单行、同任务串行队列、`taskVersionRef` 跟踪版本、离线 `makeTaskUpdateOp` 入队、在线 `applyTaskUpdate`、冲突进 dead-letter 并回滚、网络错误入队不回滚、完成后 `requestNextRecurringTask`。
- `deleteTask`：在线 `mutate_trash` 软删除，离线入队 `{ deleted_at }`，成功后清 `?task=`，toast 可撤销。
- `selectedBlockingPrerequisites` 来自 `getTaskDependencyView`。完成确认在 `TaskInlineDetail` 内部，不在页面。
- `fetchTasks` 成功后清空 `taskVersionRef`。`organize:tasks-changed` 触发静默刷新。

## 可复用边界

- `useTaskWorkspaceData` 已返回 `tasks` / `lists` / `dependencies` / `refetch` / `supabase`，但没有 `setTasks`。事件刷新会把 `loading` 设为 true，日历会盖上一层遮罩。
- `TaskInlineDetail` 通过 `onUpdate` / `onDelete` / `onClose` / `onOpenTask` 交给页面。没有单独的「打开完整页面」按钮；`onOpenTask` 用于子任务和依赖，复制链接会写出 `/tasks/<id>`。
- 日历快捷键在 `TaskMonthView` 里用 `useHotkey` 注册。`useHotkey` 默认在 `input` / `textarea` / `select` / `contentEditable` 上不触发。Esc 目前只取消拖拽/拉伸/框选。
- 月视图空白、日/周时间网格、手机议程的添加都走 `onDateClick`。

## 实现决定

- 抽出 `useTaskMutations`，列表页改为调用它，语句与原先一致。
- 日历用同一 hook。工作台补上 `setTasks`，事件刷新改为静默，成功加载后清版本表。
- 点击任务写 `?task=`，不 `push`。桌面详情在右侧，手机整栏替换日历（与列表页相同）。
- 拖拽改期和拉伸走 `updateTask`。
- 详情打开时，点日期空白只关面板。Esc 关面板；输入框里的 Esc 仍由 `useHotkey` 让掉。
- 给详情加可选 `onOpenFullPage`。日历传入后出现「打开完整页面」，列表不传，菜单不变。关联任务仍用 `onOpenTask` 换 `?task=`。

## 完成报告

已合并。本文件仍只留本地。

### 用户能感受到的变化

在待办日历里点任务，不再跳到 `/tasks/<id>`。右侧打开和列表页同一块详情，可以改标题、勾完成、改时间、改优先级和清单、删除。日历停在原来的月/周/日/年视图和日期。✕、Esc、点日历空白都会关掉面板。窄屏上日历让出整列，详情占满。菜单「打开完整页面」仍进入任务整页。拖拽改期或拉伸如果和其他设备冲突，会提示并回到改之前的位置。完成的任务块继续用删除线。

### 改动文件

- `apps/web/lib/tasks/use-task-mutations.ts`（新建，列表和日历共用）
- `apps/web/lib/tasks/use-task-mutations.test.ts`
- `apps/web/lib/tasks/workspace.ts`（`setTasks`、静默刷新、加载成功回调）
- `apps/web/app/(main)/tasks/page.tsx`（改为调用 hook）
- `apps/web/app/(main)/tasks/calendar/page.tsx`
- `apps/web/app/(main)/tasks/calendar/page.test.tsx`
- `apps/web/components/tasks/task-inline-detail.tsx`（可选「打开完整页面」）
- `apps/web/components/tasks/task-month-view.nav.test.tsx`

### 测试

`apps/web`：`npx tsc --noEmit` 通过，`npm run lint` 通过，`npx vitest run` 为 343 个文件通过、1 个跳过，2790 个测试通过、2 个跳过。其中 hook 8 条（applied、失败回滚、conflict、offline、网络错误、串行版本、重复任务、在线删除），日历详情 3 条，导航守卫新增 1 条。

CI：verify、db-test、e2e-test、sw-e2e、collab-e2e 全绿。`collab-e2e` 第一次在笔记双人并发编辑超时（与本次改动无关），重跑通过。

### PR 与合并提交

- PR：https://github.com/joyworkon/Organize/pull/474
- 合并提交：`8e4d79c98216beaa3e6b70f44bf7a9061d33af70`（`8e4d79c`，squash 到 master）

### 遗留

- 年视图没有任务块，点月份和日期仍只下钻。
- 详情打开时，时间网格上的拖拽新建会被当成点空白，只关面板；再点一次空白才打开添加框。
- 日历不展示离线待同步条数；冲突仍写 dead-letter，但不在日历上列出。
- `organize:tasks-changed` 的静默刷新仍可能盖掉尚未返回的乐观编辑，和列表页同一类竞态。
