# calendar-month-day-popover 勘察（2026-10-20）

分支：`feat/calendar-month-day-popover`（从 master `7bde43c` / #476 拉出）。本文件只留本地，不提交。

## 月网格现在怎么画

`TaskMonthView`（`apps/web/components/tasks/task-month-view.tsx`）桌面月视图在 `mode === "month"` 里，`hidden md:flex` 的 6×7 网格（约 L1509–1601）。每一周是 `.relative.grid.flex-1.grid-cols-7`，前 7 个子节点是日期格，后面绝对定位任务条。pointer 测试靠这个 class 和 `children[3]` 找格子，靠格子里第一个 `button` 找任务条——日期数字改成按钮后，那个 `querySelector("button")` 会指到日期按钮，必须改成认 `button.absolute`。

格子是带 `onClick → onDateClick(date)` 的 `div`。左上日期是 `h-7 w-7 rounded-full` 的装饰 `div`（今天再加 `bg-primary`）。右下条带：第一条 `CountdownChip`，倒数日多于 1 条时静态 `+{n-1}`，`hiddenByCol[col] > 0` 时静态 `+{hidden}`。两段 `+N` 都不是按钮。

`layoutWeekSegments`（约 L1158–1206）按本地日期（`dateOnly`）判断任务是否盖住这一周，泳道 `< MAX_LANES`（3）的留下，其余按列累加 `hiddenByCol`。跨天任务首尾日都算。弹层条数必须用同一套比较，不能用日视图里 `start < dayEnd && end >= dayStart` 的时刻比较。

手机月议程（`md:hidden`，约 L1603–1696）不改。

## 已有、要复用的行为

- 年视图钻取（约 L1723–1731）：`setSelectedDate(当天)`、`setCursor(当月 1 日)`、`setMode("day")`，并同步三个 ref。月视图日期数字、Shift+Enter、弹层「在日视图打开」应走这同一段，不要再写一份。字母 `d` 仍走 `switchMode` + `dateForDayView`，不改。
- 页面级 ←/→/t/d/w/m/y 在 `runCalendarNav`：先 `hasOpenDialog()`（`use-hotkey.ts` 查 `role=dialog|menu|listbox`），再 `step` / `goToday` / `switchMode`。`calendar-keyboard.ts` 的 `matchCalendarNavKey` 只做按键匹配，不看焦点。
- Radix `PopoverContent` 自己带 `role="dialog"`，`aria-haspopup="dialog"` 也是 Trigger 默认值。弹层打开后现有 `hasOpenDialog()` 就会挡住日历快捷键，不必再加一套弹层判定。
- 倒数日页 `/tasks/countdown` 不读定位参数。弹层里的倒数日只链到这个路径。
- 共享 `Button` 在桌面仍有 `md:min-h-8`。月格条带只有约 20px，`+N` 和日期圆必须用 `md:min-h-0` 压过这档，否则会被 `overflow-hidden` 裁掉。
- 任务条 pointer 拖动、`onTaskClick`、`?task=` 面板都不改。

## 键盘冲突

`useHotkey` 在 window 冒泡阶段听按键。格子自己的 `onKeyDown` 会 `stopPropagation`，同时 `runCalendarNav` 对「焦点在月网格 `gridcell` 内」的 ←/→ 直接返回（新函数 `isMonthGridCellEventTarget`）。任务条在格子外面，←/→ 仍翻页。t/d/w/m/y 在格子上照旧。

跨月移动要同步写 `cursorRef`，并用 ref 记住尚未提交的落点，否则按键连发会停在同一天。翻月后焦点留在目标日，不重置成 1 日。

## 验收时要对上的数

某一列：`tasksOnDay(tasks, day).length === 盖住该列的可见段数 + hiddenByCol[col]`。按钮文案是「折叠任务数 + 除第一条以外的倒数日」；只有折叠倒数日时也显示。`aria-label` 用当天任务加倒数日的总数。

## 完成报告

### 用户能感受到的变化

桌面月视图里，某一天超过三条时，右下角「+N」可以点开当天卡片，列出这一天的全部任务（含跨天、含已完成）和全部倒数日。点任务关掉卡片并打开原来的右侧任务面板；点倒数日进入 `/tasks/countdown`。卡片里「在日视图打开」进入这一天，「添加」在这一天新建。Esc 或点外面关掉后，焦点回到「+N」。

点日期数字进入该日的日视图，今天仍是圆底高亮。点格子空白处仍是添加。

Tab 进月网格后，方向键按天或按周移动，Home / End 到本周首尾。从月末再按 → 会进入下月 1 日并停在那一格。Enter 或空格添加，Shift+Enter 打开日视图。格子里的 ←/→ 不再同时翻月；任务条上和格子外的 ←/→ 仍翻页。

### 改动文件

- `apps/web/components/tasks/task-month-view.tsx`
- `apps/web/components/tasks/task-month-view.test.ts`
- `apps/web/components/tasks/task-month-view.popover.test.tsx`（新）
- `apps/web/components/tasks/task-month-view.pointer.test.tsx`（拖拽目标改认 `button.absolute`）
- `apps/web/lib/tasks/calendar-keyboard.ts`
- `apps/web/lib/tasks/calendar-keyboard.test.ts`

### 测试

本地 `apps/web`：`npx tsc --noEmit`、`npm run lint` 通过。`npx vitest run`：349 个文件通过、1 个跳过；2835 条通过、2 条跳过。

新增 12 条：弹层 7 条；`tasksOnDay` 2 条；焦点落点与「+N」计数 2 条；`isMonthGridCellEventTarget` 1 条。

### PR 与合并

- PR：https://github.com/joyworkon/Organize/pull/477
- CI：verify、db-test、e2e-test、sw-e2e、collab-e2e 全绿后 squash 合并
- 合并提交：`d9dfb373505c28839c27647eb3b029163c46db77`（`d9dfb37`）
- master 已快进到该提交

### 遗留

- 弹层里的任务不能拖出去改期。任务书把这项标成可选，现有格子上的拖动改期没动。
- 点外面关闭后焦点回到「+N」已在 `onCloseAutoFocus` 里实现。组件测试只断言了 Esc。
- 没有在真实浏览器里点过这条路径。行为由 jsdom 组件测试和 CI 覆盖；现有 e2e 不专门点「+N」或日期数字。
- 本文件未提交。
