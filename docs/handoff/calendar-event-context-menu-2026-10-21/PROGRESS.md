# PROGRESS（calendar-event-context-menu，本地不提交）

## 勘察结论（2026-10-21）

- 任务列表右键菜单 = `ListItemContextMenu`（components/context-menu/context-menu-list.tsx），用自制
  `components/ui/context-menu.tsx`（非 Radix）：无子菜单、无键盘导航、菜单项是 div 无 Enter/Space 激活、
  无 onOpenChange/焦点恢复。画布菜单（canvas-context-menu.tsx）用同一原语 + `MenuOpener`（useContextMenu().openMenu）
  编程式打开，分组用「heading 行 + 平铺条目」而非子菜单。
- `useTaskMutations.deleteTask` 已带软删 + 撤销 toast（mutate_trash restore）；`toggleTaskDone`（calendar/page.tsx）
  已带撤销 toast；`updateTask` 乐观更新失败回滚。复制任务先例：task-inline-detail.tsx `duplicate()`
  （标题加「 副本」、status todo、recurrence_rule null、is_pinned false、直接 insert tasks 表）。
- 日历条目渲染点：TimeGridView 全天/跨天 chips + 定时块（桌面周/日视图）；月网格 segments（绝对定位跨天条）；
  MonthDayPopover（月格「+N 更多」弹层行）；DayView 行（手机周议程）；MobileMonthView AgendaDaySection 行（手机月议程）。
  条目都是 button（议程行是 div 内嵌 title button）。
- 重复投影（isRecurringProjection）：checkbox 不渲染、拖拽/resize/⌥键盘改期全部禁用，点击打开源任务。
- 倒数日芯片有自己的 Popover（点击编辑/删除）+ 拖拽改期，本任务不动它。
- `hasOpenDialog()`（use-hotkey）检测 `[role="dialog"], [role="menu"], [role="listbox"]` → 菜单内容加 role="menu"
  后，日历全局热键 n/t/d/w/m/y/方向键在菜单打开时自动让位（画布菜单已如此）。
- e2e：mock 后端 + playwright chromium，baseURL 3100；日历用例见 e2e/calendar-complete-toggle.spec.ts
  （`button.absolute` hasText 取月视图条、`[data-calendar-quick-create]` 输入标题回车创建、390 宽手机议程）。
- 组件测：jsdom + createRoot + act 手写 harness（无 testing-library），先例 task-month-view.recurring.test.tsx。

## 设计决策

1. **菜单原语**：复用 `ui/context-menu.tsx`（与任务列表/画布同原语 → 视觉天然一致），做**纯增量增强**：
   - `ContextMenu` 加 `onOpenChange`；openMenu 记录 activeElement，Escape/选择类关闭时恢复焦点（preventScroll），
     点外/滚动关闭不恢复（避免抢走用户点击目标）。
   - `ContextMenuContent` 默认 `role="menu"`（画布本就显式传；使 hasOpenDialog 识别）+ ↑/↓/Home/End 焦点移动。
   - `ContextMenuItem` 支持 Enter/Space 激活（原来键盘无法选中，纯补齐）。
   - 不加真正的嵌套子菜单。
2. **改期分组**：canvas 式 heading（「改期」+ 平铺 今天/明天/下周一/清除日期）。weekStart=0 时第三项文案「下周日」。
3. **单例菜单**：TaskMonthViewContent 持有 `taskMenu` 状态（task/x/y/keyboard/anchorEl），渲染一个
   `CalendarTaskMenu`（新组件 components/tasks/calendar-task-menu.tsx），各视图只需上报
   `(task, 坐标, 来源)`。TaskMonthView 新增 props：onRescheduleTaskShortcut / onDuplicateTask / onDeleteTask
   （page.tsx 提供；toggle/打开详情复用现有 props）。
4. **纯函数 lib/tasks/calendar-reschedule.ts**：
   - `rescheduleShortcutTarget(shortcut, now, weekStart)` → 目标日（today/tomorrow/nextWeekStart=下周第一天）。
   - `calendarReschedulePatch(task, shortcut, now, weekStart)` → Partial<Task>：今天/明天/下周 = 按本地日历日
     整体平移 start+end（保留墙钟时刻与时长，跨 DST 稳）；clear = start/end/due 全 null（updateTaskInner 会
     自动把 due_date 归 null，但显式传）。due-only 任务以 due_date 为锚。
   - 清除日期与改期都给撤销 toast（page.tsx 存旧值，撤销按钮恢复）。
5. **投影实例菜单**：只有「打开详情」（打开源任务）+ 一条 disabled 提示行「重复任务的后续发生，请在原任务上修改」
   （title 同文案），不渲染 改期/完成/复制/删除（与 checkbox 隐藏、拖拽禁用一致）。
6. **键盘**（handleCalendarTaskKeyDown 共享函数，挂在各任务条目上）：
   - Enter 保持原生（打开详情）；Space / x 切换完成（Space 需 preventDefault 阻止原生激活按钮）；Delete/Backspace
     删除（走 deleteTask，自带撤销）；Shift+F10 / ContextMenu 打开菜单（keyboard 来源 → 聚焦第一个可用项）。
   - 带修饰键（meta/ctrl/alt）不处理（⌥↑/⌥↓ 微调保留）；target 在 checkbox 内不处理（它自己处理 Space/Enter）。
7. **移动端长按**（useTaskLongPress hook，pointerType!=="mouse" 才启用）：500ms、位移 ≥8px 取消（不干扰拖拽/滑动）；
   触发时先取消进行中的拖拽会话（TimeGridView 用 cancelActiveGesture；月网格给 MonthDragState 存 element 以便
   释放 capture + suppress click），并在源元素上挂一次性 capture click 吞掉随后的 click。菜单定位在触点，
   手指抬起时的兼容 mousedown 落在菜单自身（data-context-menu-content）不会误关。
8. **倒数日**：不套任务菜单（现状保留）。
9. **不动**：blockId/文档 JSON/revision/队列/角色 RPC/ydoc；无新后端 RPC（复制=现有 insert 路径）；
   task-card 现有行为与选择器不变（原语增强为纯增量）。

## 实施记录

- [x] 勘察
- [x] lib/tasks/calendar-reschedule.ts + 单测
- [x] ui/context-menu.tsx 增量增强（onOpenChange/role=menu/键盘导航/Enter 激活/焦点恢复）
- [x] components/tasks/calendar-task-menu.tsx（菜单层 + 键盘处理 + 长按 hook）+ 组件测
- [x] 接入：TimeGridView（chips/定时块）、月 segments、MonthDayPopover 行、DayView 行、MobileMonthView 行
- [x] page.tsx：rescheduleShortcut（撤销 toast）/duplicate/onDeleteTask 传入
- [x] e2e calendar-task-menu.spec.ts（月右键改明天+撤销、右键删除+撤销、键盘 Delete、周/日视图、390 长按）
- 验证：tsc / lint / vitest 全量 / e2e 相关用例 — 进行中

## 第二轮补完（2026-10-21，ZCode GLM-5.3 接力）

- HANDOFF 说 e2e 文件不存在属实，本轮补写 e2e/calendar-task-menu.spec.ts（5 用例）。
- mock-client.ts 上一轮有一处误触格式损伤（两行并一行，无语义），已还原；并补了
  `mutate_trash`(task) mock：048 语义（软删级联子树 / restore 整树恢复）。此前 mock rpc 对
  未知名字假成功无副作用，右键删除在 mock 下会「删除后刷新回来」，e2e 不真实。
- 长按补吞 mousedown：Chromium 抬指可能合成 mousedown 落在源行上，会被菜单的
  「点外关闭」误判；与 click 一样在源元素 capture once 吞掉。组件测加了对应断言。
- e2e 两个坑：①月视图任务条绝对定位于周 row，DOM 不是 gridcell 子元素，位置断言
  改用 boundingBox 几何包含（expectInside/expectOutside）；②手机月视图「添加」锚定的
  不是今天（实测落在上周日 10/18），周议程按选中日过滤，测试里先长按改到「今天」再切周。
- 验证：tsc ✓、pnpm lint ✓（零警告）、vitest 3365 全过 ✓、新 e2e 5 用例 ✓、
  calendar-complete-toggle / calendar-quick-create 回归 ✓、全量 e2e 170 过 0 挂。

## 收官（第三轮）

- 提交 efa1703（10 个本任务文件）→ PR #499 → CI 五项全绿（verify 4m18s / db-test 1m29s /
  e2e-test 10m19s / sw-e2e 4m46s / collab-e2e 11m59s）→ squash 合并为 master 72cc5d5，
  远程与本地特性分支已删，本地 master 已与 origin 同步。任务完成，无遗留。
