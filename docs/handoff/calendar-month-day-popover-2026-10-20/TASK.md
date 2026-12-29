# calendar-month-day-popover-2026-10-20 — 月视图「+N 更多」当天弹层 + 日期数字进日视图 + 单元格键盘可达

## 用户能感受到的变化
桌面月视图里，一天任务多于 3 条时右下角的「+2」现在能点：弹出一个当天卡片（像 Google 日历的「更多」），列出这一天**全部**任务和倒数日，点任务就地打开右侧任务面板，点「在日视图打开」跳到那天的日视图，点「添加」在这天新建。点格子左上角的日期数字直接进入那天的日视图（不再弹添加框）；点格子空白处仍是添加。整个月格还能用键盘走：Tab 进网格后方向键移动日期、Enter 添加、Shift+Enter（或数字按钮）进日视图。

## 现状问题（已查代码，master `7bde43c` / #476）
文件 `apps/web/components/tasks/task-month-view.tsx`（约 1940 行）：
1. **「+N」只是静态文字**（约 L1533–1537）：`hiddenByCol[col] > 0 && <span ...>+{hiddenByCol[col]}</span>`。`layoutWeekSegments`（约 L1156–1205）把泳道 ≥ `MAX_LANES`(3) 的任务折叠成数字，用户**没有任何办法在月视图里看到被折叠的任务**，只能切到日/周视图。
2. **倒数日只显示第一条**：`dayCountdowns[0]` + `+{dayCountdowns.length - 1}` 也是静态文字，其余倒数日看不到。
3. **日期数字不可点**：L1531 的 `<div className="flex h-7 w-7 ...">{date.getDate()}</div>` 只是装饰；整个单元格 `onClick` 一律调 `onDateClick` 打开添加对话框。年视图已改成点日期钻取进日视图（`calendar-keyboard-nav-chrome-year` / #471 附近，约 L1720–1731 `setCursor` + `setMode("day")`），月视图行为与之不一致。
4. **单元格不可键盘访问**：单元格是带 onClick 的 `<div>`，没有 role/tabIndex/键盘处理；键盘用户只能翻页、切视图，进不了某一天。

已有、不要重做：月视图 pointer 拖动改期（`startMonthDrag` 等）、日/周时间网格拖动/拖选/resize、顶栏 Button 与 ←/→/t/d/w/m/y 快捷键（`lib/tasks/calendar-keyboard.ts`）、年视图钻取、任务点开右侧 `TaskInlineDetail` 面板（`?task=`，#474）、手机月议程（md 以下，不动）。

## 目标行为
### A. 「+N 更多」当天弹层（桌面 md+ 月视图）
1. 把每格右下的「+N」改成真正的按钮（共享 `Button` 的 ghost/link 小尺寸变体或等价 token 样式，`aria-label="查看 X月X日 全部 N+3 项"` 之类，aria-haspopup="dialog"），点击时 `stopPropagation`，不触发单元格添加。倒数日「+N」并入同一入口（若当天只有折叠的倒数日没有折叠任务，也显示这个入口）。
2. 用现有 `components/ui/popover.tsx`（Radix Popover）实现弹层，锚在该单元格；内容：
   - 标题：「10月20日 周二」（与现有日期格式工具一致）＋右上角「在日视图打开」按钮（共享 Button，点后 `setCursor(该日)` + `setMode("day")` 并关闭弹层）。
   - 当天**全部**任务（含跨天任务覆盖这一天的部分、已完成的划线样式），按现有排序/分类配色（`categoryClass`）列出，每行显示勾选框样式状态、标题、`timeLabel`。点击行 → 关闭弹层并调用 `onTaskClick(task)`（即打开任务面板）。行内也支持把任务**拖出**到其他日期改期则是加分项，不强求；不做也不得破坏现有 segments 拖拽。
   - 当天全部倒数日（`CountdownChip`），可点击跳到 `/tasks/countdown`（若该页面支持定位参数就带上；不支持就只跳页面，不要新增后端/路由）。
   - 底部「添加」按钮 → 关闭弹层并调用 `onDateClick(该日)`。
   - 列表很长时弹层内部滚动（max-h 约 60vh），宽度约 w-72，不超出视口（Radix collision 处理即可）。
   - Esc / 点外部关闭，焦点回到「+N」按钮；弹层打开时日历自身的 ←/→/t/d/w/m/y 快捷键不得被触发（参照 `calendar-keyboard.ts` 现有的可编辑元素/对话框判定，必要时补一条判定）。
3. 计算当天全部任务的逻辑抽成纯函数（如 `tasksOnDay(tasks, date)` 放在 task-month-view.tsx helper 区并导出，或 `lib/tasks/` 新文件），与 `layoutWeekSegments` 使用同一套「任务覆盖哪些天」的判定，保证弹层条数 = 可见条数 + 「+N」。
### B. 日期数字进入日视图
4. 单元格左上角日期数字改为按钮（保持圆形今天高亮样式；`aria-label="打开 X月X日 日视图"`），点击 `stopPropagation` 后 `setCursor(该日)` + `setMode("day")`。点击单元格其余空白处仍调用 `onDateClick` 添加（行为不变）。复用年视图钻取的同一段逻辑，不要写第二份。
### C. 月网格键盘可达（roving tabindex）
5. 月网格作为 `role="grid"`，每周一行 `role="row"`，单元格 `role="gridcell"`；同一时刻只有一个单元格 `tabIndex=0`（默认今天，若今天不在本月则本月 1 日），其余 -1。
6. 焦点在单元格时：←/→/↑/↓ 移动一天/一周（跨月时翻页并保持焦点在目标日）；Home/End 到本周首/末；Enter 或空格 → `onDateClick(该日)`（添加）；Shift+Enter → 进日视图。单元格有清晰的 `focus-visible` 环（与共享 Button 相同 token）。
7. **冲突处理**：页面级 ←/→ 翻页快捷键（`calendar-keyboard.ts`）在焦点位于月网格单元格内时不得再翻页（否则一次按键翻页+移动两件事）；在别处仍照旧翻页。在 PR 描述写清这条优先级。
8. 拖动改期（pointer）、任务条点击、手机议程不受影响；任务条 button 本身仍可 Tab 到（可在单元格之后的 tab 顺序里，保持现状即可）。

## 涉及文件（预计）
- `apps/web/components/tasks/task-month-view.tsx`（主体）
- `apps/web/lib/tasks/calendar-keyboard.ts` 及测试（如需补判定）
- 可能新增 `apps/web/components/tasks/calendar-day-popover.tsx`（若拆出组件更清晰）
- 测试：`task-month-view.test.ts`（纯函数）、`task-month-view.nav.test.tsx` 或新建 `task-month-view.popover.test.tsx`（组件：+N 打开弹层列出全部、点行调用 onTaskClick、在日视图打开切模式、日期数字进日视图、单元格空白仍 onDateClick、方向键移动焦点/跨月、Enter 添加、焦点在格内时 ←/→ 不翻页）

## 约束
- 只用现有设计 token 与共享组件（`Button`、`Popover`），不引入新 UI 库。
- 不改任务数据结构、更新路径（`useTaskMutations` / `applyTaskUpdate`）、`?task=` 面板逻辑；不改手机议程（md 以下）。
- 保持现有 e2e/单测选择器；现有 `task-month-view*.test*` 与 `app/(main)/tasks/calendar/page.test.tsx` 全过（必要时同步改测试并在 PR 说明原因）。

## 验收标准
- 月视图一天 5 个任务：格内显示 3 条 +「+2」按钮；点击弹层列出 5 条，点第 4 条打开任务面板。
- 倒数日 ≥2 条时弹层里全部可见。
- 点日期数字进入该日日视图；点格子空白仍弹添加。
- 纯键盘：Tab 进月网格 → 方向键移动 → Enter 弹添加 / Shift+Enter 进日视图；格内 ←/→ 不翻页，焦点到月末再 → 进入下月 1 日。
- 本地 `npx tsc --noEmit`、`npm run lint`、`npx vitest run` 全过；CI 五项全绿后 squash 合并。
