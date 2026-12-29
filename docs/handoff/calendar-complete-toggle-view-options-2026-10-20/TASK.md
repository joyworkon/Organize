# 日历：就地勾选完成 + 显示选项（隐藏已完成 / 倒数日、周起始日、周末）

## 现状问题（已查代码）
- `apps/web/components/tasks/task-month-view.tsx` 月视图芯片（约 L1364）、多日横条（约 L1965）、日视图/列表（约 L2122）以及 `calendar-mobile-month.tsx`（约 L290）里的「完成」方框只是 `<span>` 展示，点不了。用户想在日历里把一件事标完成，必须打开 peek/详情，操作很绕。
- 日历没有任何显示选项：已完成任务一直占位置（只是删除线），倒数日无法隐藏，周固定从某一天开始，无法隐藏周末。月格子拥挤时用户没有办法减负。

## 目标行为
A. **就地勾选完成**：月视图芯片、多日横条、周/日时间格事件、日视图列表、手机月视图 agenda 的方框都变成真正的可点击 checkbox（button role="checkbox" + aria-checked，键盘 Space 可切换），点击只切换完成状态，不触发打开 peek、不触发拖拽。走现有 `useTaskMutations` 的状态更新路径（乐观更新 + 失败回滚 + toast，与列表页一致），不新写 API。重复任务投影（`isRecurringProjection`）保持不显示方框（或禁用并说明），不要误改母任务。
B. **完成反馈**：勾选后芯片立即变为已完成样式（沿用现有 done 样式），显示带「撤销」的 toast；撤销恢复原状态。
C. **显示选项菜单**：日历工具栏（今天/翻页按钮附近）加一个「显示」按钮，用现有 Popover/DropdownMenu 共享组件，含：
   - 显示已完成任务（开/关）
   - 显示倒数日（开/关）
   - 周起始日：周一 / 周日（影响月视图与周视图列顺序、迷你月历）
   - 显示周末（开/关；关时周视图与月视图只显示工作日列，布局自适应）
   选项持久化到 localStorage（按用户），刷新后保持；默认值与当前行为一致（不改变老用户首屏）。
D. 隐藏已完成时：如果某天因此为空，月格子不显示「+N 更多」残留；隐藏后勾选一条任务完成，它应在撤销窗口后（或立即，附 toast 撤销）从视图淡出，不要瞬间跳动错位。
E. 手机端（390 宽）：显示选项以底部面板/同一 Popover 适配，触控目标 ≥ 40px；checkbox 点击区域足够大但不吞掉拖拽/滑动翻页。
F. 键盘与可访问性：显示按钮有 aria-label 与 title；菜单可方向键/Tab 操作，Esc 关闭并还焦点。

## 涉及文件（预计）
- `apps/web/components/tasks/task-month-view.tsx`、`calendar-mobile-month.tsx`、`calendar-shared.tsx`
- `apps/web/app/(main)/tasks/calendar/page.tsx`（接线 mutation、选项状态、过滤 visibleTasks/countdowns）
- 可新建 `apps/web/lib/tasks/calendar-view-options.ts`（读写 localStorage + 纯函数：周起始/工作日列计算、过滤）
- 相关单测/组件测与 e2e

## 约束
- 只用现有设计 token 与共享组件，不引入新 UI 库；不改 tasks/countdown_days 表结构、RLS、migration；不改保存队列/离线队列语义。
- 现有拖拽改时间/改时长/拖拽新建/全天⇄定时转换/月视图拖拽/快速新建/peek/键盘导航不能回退；保持现有 e2e 选择器。
- 不在编辑器/画布祖先加 transform/contain。

## 验收标准
- 各视图点击方框能切换完成且不打开 peek、不触发拖拽；失败回滚；toast 撤销可用。
- 显示选项四项都生效且刷新后保持；默认值下界面与现在一致。
- 周起始日切换后月/周视图列、日期、今天高亮、拖拽落点都正确（加单测覆盖日期计算）。
- 新增单测（选项读写、过滤、周起始/工作日列计算）+ 组件测（checkbox 点击不冒泡到 peek/拖拽）+ 至少 1 条 e2e。
- tsc / lint / vitest 全过；CI 五项全绿后 squash 合并；PR 描述先写用户能感受到的变化。
