# 日历：未排期任务托盘 + 拖入排期 + 拖动改期可撤销

## 现状问题
- `/tasks/calendar` 只显示有日期的任务。没有日期的待办在日历里完全看不到，用户想「把这件事排到周四下午」只能离开日历去任务详情里填日期。
- 月格/日周时间格的拖动改期（`rescheduleTask`）、拖边调时长、全天⇄定时互转，都是直接保存、没有撤销；而右键菜单改期（`rescheduleTaskShortcut`）和勾选完成已有「撤销」toast，体验不一致。拖错了只能再拖回去。

## 目标行为
1. **未排期托盘（桌面）**：日历工具栏加一个开关按钮（稳定 `aria-label="未排期任务"`，显示数量徽标），打开右侧（或与现有详情面板同侧且不冲突的）托盘，列出当前用户未完成、无 `schedule_start_at` 且无 `due_date` 的任务（按现有任务排序/置顶规则；有搜索框按标题过滤即可）。空状态给一句友好文案。开关状态记在 localStorage（沿用 calendar-view-options 的存储方式，按用户隔离）。
2. **拖入排期**：从托盘把任务拖到：
   - 月格某天 / 日周全天行 → 设为该日全天任务；
   - 日周时间格 → 设为该时刻开始、默认时长（与快速新建默认时长一致，如 30 或 60 分钟，以现有常量为准）、吸附到现有网格步长的定时任务。
   - 拖动中显示与现有拖动改期同风格的落点预览；Esc 取消；落在日历外取消。复用现有 pointer 拖动基础设施（#462/#465/#484 的实现），不要引入 HTML5 DnD 或新拖拽库。
   - 托盘里每条任务也提供键盘/点按替代：「排到今天」「排到明天」快捷按钮（复用 calendar-reschedule 的补丁逻辑）。
3. **撤销一致**：拖入排期、月格/日周拖动改期、拖边调时长、全天⇄定时互转，成功后都弹与 `rescheduleTaskShortcut` 同样式的 toast（如「已排到 10月24日 14:00」「已改期到 10月25日」「已调整时长」），带「撤销」按钮，撤销恢复先前 `schedule_start_at/schedule_end_at/due_date/all_day`。把三处重复的撤销按钮 createElement 抽成一个小 helper。失败仍走 useTaskMutations 的回滚与错误提示。
4. **移动端**：不做拖拽；在移动端视图提供进入托盘的入口（底部 sheet 或复用现有 sheet 组件），只用「排到今天/明天/所选日期」按钮排期。
5. 显示选项（隐藏已完成等）不影响托盘以外的现有逻辑；重复任务、倒数日不进托盘。

## 主要涉及文件（先读，以实际代码为准）
- `apps/web/app/(main)/tasks/calendar/page.tsx`（rescheduleTask / updateTaskSchedule / rescheduleTaskShortcut / toast）
- `apps/web/components/tasks/task-month-view.tsx`、`calendar-shared.tsx`、`calendar-mobile-month.tsx`、`calendar-task-menu.tsx`
- `apps/web/lib/tasks/reschedule.ts`、`calendar-reschedule.ts`、`calendar-drag-create.ts`、`calendar-view-options.ts`
- 新增建议：`apps/web/lib/tasks/calendar-unscheduled.ts`（筛选/落点→补丁纯函数）+ 测试；`apps/web/components/tasks/calendar-unscheduled-tray.tsx`
- 参考 `docs/design/page-specs.md` 待办日历一行、DESIGN.md、docs/ui-change-guide.md

## 验收标准
- 桌面：打开托盘能看到无日期任务；拖到月格某天后该任务出现在那天，托盘里消失；拖到周视图 14:00 变成 14:00 起的定时任务；Esc 取消不改数据。
- 任何拖动改期/调时长/互转/拖入后出现「撤销」toast，点撤销完全恢复。
- 移动端可通过按钮把托盘任务排到今天/明天。
- 纯函数单测（筛选、落点补丁、撤销快照）+ 至少 2 条 e2e（拖入月格、拖入时间格并撤销）；既有日历 e2e 全过。
- tsc、lint 零警告、vitest 全过；CI 五项全绿后 squash 合并。

## 不要做
- 不做多选批量排期、不改任务数据结构/RPC、不做外部日历同步、不在日历内加全局搜索。
- 不重做 #462/#465/#468/#484/#493/#496/#499/#505/#508/#511/#514 已有能力。
