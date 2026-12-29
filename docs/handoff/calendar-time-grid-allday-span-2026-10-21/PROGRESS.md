# PROGRESS — calendar-time-grid-allday-span

- 开始：2026-10-21 10:20:04 EDT（America/New_York）
- 本记录更新：2026-10-21 11:35 EDT（America/New_York）
- Agent：ZCode GLM-5.3
- 基线 master：8558abe
- 分支：feat/calendar-time-grid-allday-span（已合并并删除）
- 状态：完成。PR #505 五项 CI（verify / db-test / e2e-test / sw-e2e / collab-e2e）全绿后 squash 合并

## 任务目标

日/周 TimeGridView 全天行跨天事件改为连续横条（对齐月视图）。

## 设计决策

1. **共享布局算法**：新建 `apps/web/lib/tasks/calendar-allday-layout.ts`，把原 `layoutWeekSegments` 的切段（夹列 + continuesBefore/After）、贪心泳道、+N 折叠、createdId 换泳道整体迁入 `layoutSpanSegments(tasks, days, { allDayRowOnly, maxLanes, createdId })`。月视图 `layoutWeekSegments` 变成薄委托（`allDayRowOnly: false`，含单日任务）；时间网格全天行传 `allDayRowOnly: true`（全天任务 + 跨天定时任务，单日定时留时间网格，判定函数 `isAllDayRowTask`/`isSingleDayTimedSpan` 同口径）。两处不再有两套算法。
2. **全天行结构**：`TimeGridView` 全天行从「每列独立 chip」改为「列背景层 + 绝对定位连续条覆盖层」。列 div（grid 1/5/7 列）保留 `data-countdown-date`、倒数日拖放高亮、今日底色、落点 `bg-primary/5`；倒数日 chip 仍按日在列内顶部条带（条带高度取可见列中最高 chip 行数）。覆盖层 `pointer-events-none`、条 `pointer-events-auto`，不遮挡列内倒数日。隐藏周末时 days 已是 5 列，切段自然按 5 列。
3. **条样式对齐月视图**：`rounded-l/rounded-r` 按 continues 开合、起点列才显示勾选框、标题只出现一次；条高 24px、泳道行距 28px。新增 `data-all-day-span="起-止"` 供测试断言连续性。
4. **拖拽语义（抓取列）**：连续条整条一个按钮，pointerdown 按指针 x 算「抓取列」作为原列（jsdom 无布局时退回段起点列）。在条内任意段抓起、落回原列 = 不改期；换列 = `computeTimeGridDrop` 同区平移（保时长）。跨区转换（↔定时）、Esc、占位符、pointer capture 全部沿用既有链路，未动 `allday-timed-convert.ts`。
5. **折叠 +N**：沿用 `MAX_SPAN_LANES=3`；溢出列在追加的第 4 行渲染 `MonthDayPopover`（列表 = `allDayRowTasksOnDay`，含折叠项），复用「在日视图打开」（新增可选 prop `onOpenDay`，由 `openDayView` 接线）与 portal 右键上报（`onTaskContextMenu`）。行高随泳道数/倒数日行数自适应，空态保底 38px；快速新建预览与落点占位移到列内绝对定位（首个空闲泳道），保持 `data-calendar-create-preview` / `data-drop-placeholder` 选择器与「占位在目标列内」的既有断言。
6. **日视图延续端**：单列时跨天条两端按 continues 缺圆角 + `‹`/`›` 延续指示（aria-hidden）；跨天条 aria-label 带「标题，M月D日–M月D日」范围（重复任务仍用既有重复 aria-label，避免覆盖）。
7. **不改**：手机周议程（DayView 列表）与手机月视图、月视图渲染、blockId/JSON/RPC/ydoc、`/api`；全部用现有设计 token 与共享组件。

## 已发现并处理的坑

- 快速新建卡片对全天任务强制 `schedule_end_at: null`（calendar-quick-create.tsx L126）——全天快速建不了跨天任务。e2e 改用「跨天定时任务」（取消勾选全天、保留结束日期）造数据，恰好也是全天行覆盖的一类。
- e2e 断言 `[data-calendar-created]` 会命中手机月议程的隐藏副本（同 DOM 挂载），须限定 `[data-calendar-surface="month"]`。
- 视觉模型对截图列数有 ±1 误读；以 DOM boundingBox 真值核验（条 639→1081px 精确等于周三+2px 至周五−2px，泳道间距 28px 无遮挡）。

## 验证记录（本地，全部通过）

- `npx tsc --noEmit` ✅
- eslint 改动文件 `--max-warnings=0` 零输出 ✅
- `pnpm test` 全量：408 文件 / 3451 用例通过 ✅
- playwright（mock 构建，与 CI 同 env）：calendar-allday-span（新增）/ calendar-task-menu / calendar-quick-create / calendar-complete-toggle / a11y-button-names 全部通过 ✅

## 结果

- PR：https://github.com/joyworkon/Organize/pull/505
- 合并 commit：f13867e（squash，master 已同步，远程/本地特性分支已删）
- CI：verify / db-test / e2e-test / sw-e2e / collab-e2e 五项全部 pass
- 遗留：无已知；「全天快速新建支持跨天」可作为后续独立任务（当前产品行为如此，非本任务回归）
- 所用模型：ZCode（GLM-5.3）
