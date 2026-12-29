# PROGRESS — calendar-allday-timed-drag-convert-2026-10-20

分支：`feat/calendar-allday-timed-drag-convert`（基于 master@79aa9a1 / #483）
模型：ZCode / GLM-5.3（主会话最高档）

## 0. 完成报告（2026-10-20）

**状态：已完成并合并。** PR [#484](https://github.com/joyworkon/Organize/pull/484) → squash 合并到 master `bc814bc`，远程/本地特性分支已删，本地 master 已 `pull --ff-only` 到最新。

### 用户能感受到的变化
- **全天 → 定时**：日/周视图里把全天行的任务往下拖进时间轴，进入网格后 ghost 立刻变成 1 小时定时块跟手吸附 30 分钟槽位；松手后任务出现在时间轴，详情/列表显示为非全天、时长 1 小时。拖到 23:30 夹到 24:00，不会跨到次日掉回全天行。
- **定时 → 全天**：把时间轴上的定时块往上拖到全天行，目标列出现带任务名的虚线占位并高亮；松手后变成该日全天任务（`all_day=true`，start/end 归一到落点日 00:00）。
- 周视图跨区可同时换列（周一全天任务直接拖到周五 10:00）。
- **防误触**：按在芯片底边 / 块顶边抖动几像素不转换，需走过半个槽位（14px）才切区；Esc 取消、拖回原处不写回；短距离仍是点击打开详情。
- 保存失败走现有改期失败路径（乐观回滚 + toast）。
- 不变：全天行内改日、时间轴内改列/改时段、上下沿 resize（从热区拖到全天行也只是 resize）、拖选新建、倒数日拖拽；`timezone` / `recurrence_rule` 原样透传。
- 顺带修正：全天任务在全天行内改日时，目标列现在能看到虚线占位（之前只有跨多日任务才渲染得出来）。

### 改动文件（4 个，+638 / −72）
- `apps/web/components/tasks/task-month-view.tsx` — `TimeGridView`：`WeekDragState.zone`、`ZONE_SWITCH_PX`、`computeDragTarget` 跨区判定、`isDragTargetChanged` 统一判定、`endDrag` 调纯函数、cell 级全天占位、ghost 条件改 `zone === "timed"`。
- `apps/web/lib/tasks/allday-timed-convert.ts` — 新增纯函数 `computeTimeGridDrop` / `calendarSpanDays` / `ALLDAY_TO_TIMED_DEFAULT_MIN` / `TimeGridZone`。
- `apps/web/lib/tasks/allday-timed-convert.test.ts` — 新增 18 条单测。
- `apps/web/components/tasks/time-grid-convert.pointer.test.tsx` — 新增 15 条 jsdom pointer 测。
- `app/(main)/tasks/calendar/page.tsx` **未改**（`updateTaskSchedule` 已透传 `all_day`，`useTaskMutations` 已有乐观更新 + 回滚）。

### 测试数
- 新增 33 条（18 单测 + 15 pointer）。
- 本地：`npx tsc --noEmit` ✅；`npm run lint` ✅ 0 warnings；`npx vitest run` ✅ 367 files / 3008 tests（另 1 file / 2 tests 既有 skip）。
- CI（PR #484）五项全绿：verify 2m36s / db-test 2m33s / e2e-test 9m40s / sw-e2e 4m36s / collab-e2e 11m24s。

### PR / 提交
- PR：#484 `feat(calendar): drag tasks between all-day row and time grid to convert all-day ↔ timed`
- 分支提交：`1c59d20`；合并提交（squash）：`bc814bc`。

### 所用模型
ZCode / GLM-5.3（主会话最高档，effort=max）。

### 遗留问题 / 备注
- **定时→全天选定规则**（TASK B 要求写明）：单日 → `end = start = 落点日 00:00`；跨多日 → `end = 落点日 + (原跨越本地日历天数 − 1) 的 00:00`（`calendarSpanDays`，恰在 00:00 结束视为前一日 24:00）。指针路径上只有单日定时块能从网格拖起（跨天定时渲染为全天行芯片），跨天分支由单测覆盖。
- 转换按**起点区域**判定而非 `task.all_day`：全天行里的跨天定时任务（`all_day=false`）拖进网格也变成 1 小时定时块（丢弃原多日跨度，用户按槽位放置的意图优先）；同区拖拽维持原「不改 all_day、保时长」语义。
- 区域边界取网格顶边：拖到星期表头也视为全天落点（没有别的落点语义）。
- 键盘路径（TASK 4 可选）未做：⌥↑/⌥↓ 仍只在网格内 move/resize，不做全天↔定时切换。
- 真机/真实后端人工验收未做（jsdom pointer 测 + CI e2e 通过）。
- 既有 `edgeScroll` 的 rAF 循环在连续 pointermove 时可能叠多个循环（历史行为，未触碰）。

---

## 1. 勘察结论（2026-10-20）

### 现有拖拽结构（`apps/web/components/tasks/task-month-view.tsx` → `TimeGridView`）
- 两块相邻 DOM：全天行 `<div data-countdown-surface="all-day">`（每列一个 cell，含 `data-countdown-date`）和时间网格 `<div ref={gridRef} class="overflow-y-auto">`（每列 `[data-time-grid-day]`）。
- `WeekDragState { taskId, allDayChip, grabOffsetMin, origDayIdx, origSlotMin, dayIdx, slotMin, moved }`；`allDayChip` 既表示起点又决定落点语义。
- `startChipDrag`（全天芯片）/ `startTimedDrag`（定时块）都在源按钮上 `setPointerCapture`，`onPointerMove/Up` 挂在源按钮上，源元素保持挂载（opacity-30）。
- `computeDragTarget(clientX, clientY)`：列 = 按 grid 宽度等分；槽位 = `allDayChip ? 0 : snap30(yMin)`。**没有任何跨区判断**。
- `moved` 不是像素阈值，而是「吸附后的 dayIdx/slotMin 是否变化」；`movedRef` 一旦为 true 就拦住随后的 click（一次性）。
- `endDrag`：`all_day: Boolean(task.all_day)` 原样写回；全天 → `new Date(y,m,d)`；定时 → `new Date(y,m,d,h,m)`；`end = start + 原时长`。
- resize 热区是 `<span data-resize-edge>`，`startResize` 内 `stopPropagation()`，所以按住热区不会进入 move 拖拽（B 的「热区仍只 resize」天然成立）。
- ghost：定时 ghost（`.-rotate-2` + 虚线占位）只在 `!drag.allDayChip` 渲染；`ghostDurationMin` 对 allDayChip 已返回 60。
- 全天行占位符现状：渲染在 `chips.map` 里的被拖任务包裹层内 → **单日全天任务拖到别的日期时目标列其实没有占位符**（任务不在目标列的 chips 里）；只有跨多日任务才看得到。本任务把占位符提到 cell 级别顺带修正。
- edgeScroll 仅对 `!allDayChip` 生效。

### 页面接线（`app/(main)/tasks/calendar/page.tsx`）
- `updateTaskSchedule` 直接把 `all_day/timezone/recurrence_rule` 透传给 `useTaskMutations().updateTask`。
- `updateTaskInner` 已有：乐观 `setTasks` 合并 patch（含 `all_day`）→ 失败 `rollbackTask()` + destructive toast（「保存失败，已回滚」/ 冲突 / 不存在 / 离线入队）。**页面无需改动**。

### 全天任务存储约定
- `TaskDatePicker.apply`：全天 start = 本地 00:00；单日模式 end = null；范围模式 end = 结束日 23:59。
- 现有全天芯片拖拽写回 `end = newStart + (end − start)`，对 end=null 的单日全天任务会写成 `end = start`（00:00）。
- `isTaskOverdue` 对 `all_day` 自动延到当日 23:59:59.999；`layoutDayTimedEvents` 跳过 `all_day`；`dayAllDay` 用 `dateOnly(end)` 算跨度 → end 用 00:00 或 23:59 对渲染/逾期无影响。

### 测试基建
- `time-grid-create.pointer.test.tsx` / `time-grid-resize.pointer.test.tsx`：jsdom + `createRoot`，mock 列/grid 的 `getBoundingClientRect`（grid top = −200，1 分钟 = 56/60 px），`setPointerCapture` 三件套用 `Object.defineProperties` 补；`pointer()` 用 `MouseEvent` 加 `pointerId/isPrimary`。
- e2e：只有 `ui-adoption.spec.ts` 访问 `/tasks/calendar` 截图，无拖拽选择器依赖。月视图测试里的 `.border-dashed` 断言属于 `TaskMonthView`，与时间网格无关。

## 2. 设计决策

### 区域模型
- `WeekDragState` 新增 `zone: "all-day" | "timed"`（当前落点区域）；`allDayChip` 保留为「起点」（决定哪个元素持有 capture / 哪个原卡片半透明）。
- 区域判定：`clientY < gridRect.top` → all-day，否则 timed（全天行紧贴网格上方；拖到星期表头也视为全天，没有别的落点语义）。
- **跨区阈值**：离开起点区域需要指针相对 pointerdown 的纵向位移 ≥ `ZONE_SWITCH_PX = HOUR_HEIGHT / 4`（14px，半个 30 分钟槽位），避免按在芯片底边 / 块顶边时几像素抖动误转换；回到起点区域不需要阈值。同区行为（列/槽位吸附）不变。
- `moved` = `zone ≠ origZone || dayIdx ≠ origDayIdx || (zone === timed && slotMin ≠ origSlotMin)`，`moveDrag` / `edgeScroll` / `endDrag` 共用同一判定。
- edgeScroll 只在 `zone === "timed"` 时运行。

### 纯函数 `lib/tasks/allday-timed-convert.ts` → `computeTimeGridDrop({ start, end, allDay, from, to, day, slotMin })`
| from → to | all_day | start' | end' |
|---|---|---|---|
| 同区（from === to） | 原值不变 | all-day：落点日 00:00；timed：落点日 @ slotMin | start' + (end − start)（与现有 endDrag 完全一致） |
| all-day → timed | **false** | 落点日 @ slotMin | `min(start' + 60min, 落点日 24:00)` |
| timed → all-day | **true** | 落点日 00:00 | 落点日 + (原跨越本地日历天数 − 1) 的 00:00 |

- 转换规则按**起点区域**而不是 `task.all_day` 判定：全天行里也有「跨天定时」任务（`all_day=false`），把它拖进某个小时槽位时用户要的就是一个 1 小时定时块；同区拖拽则维持现有「不改 all_day、保时长」语义。
- 全天→定时默认 60 分钟（`ALLDAY_TO_TIMED_DEFAULT_MIN`，与网格轻点新建的 1 小时一致）；落在 23:30 时夹到 24:00（30 分钟），避免 end 跨到次日而掉回全天行。
- **定时→全天选定规则**：单日 → `end' = start'`（与现有全天芯片拖拽把 null end 写成 start 的形状一致，详情里的日期选择器仍显示「日期」单日页签）；跨多日 → 保留本地日历天数（`calendarSpanDays`，结束恰在 00:00 视为前一日 24:00，与 `isSingleDayTimed` 一致）。指针路径上只有单日定时块能从网格拖起（跨天定时渲染为芯片），跨天分支由单测覆盖。
- `timezone` / `recurrence_rule` 继续原样透传。

### UI
- 全天行每个 cell 在 `zone === "all-day" && moved && dayIdx === di` 时渲染虚线占位（含任务标题）并加 `bg-primary/5`；删掉原来挂在芯片包裹层里的占位符。
- 网格列 ghost / 虚线占位条件由 `!drag.allDayChip` 改为 `drag.zone === "timed"`；chip 进入网格后 ghost 高度按 60 分钟。
- 只用现有 Tailwind 类与 `--radius-md` token，无新库、无 globals.css 改动。
