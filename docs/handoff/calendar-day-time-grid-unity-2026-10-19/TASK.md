# 任务：日历「日」视图时间网格统一（对齐周视图拖拽改期）

> 执行 Agent：Codex（ChatGPT App CLI 0.163，模型 **gpt-6.1-sol**）
> 难度：中（复用既有 WeekGridView 指针拖拽，扩展为 N 列；日模式接线 + 今天「此刻」指示线 + 单测）
> 规划：Organize 接力看护 / 五狗；方向：笔记 / 构思画布 / **日历** UX（用户可感知的交互统一）

仓库：`/Users/k/Documents/ZCode/Organize`。基线：master（合并 #458 `ad67358` 或更新）。只做下面这一件事，不要扩大范围。

## 当前问题（用户能感受到）

`/tasks/calendar` 顶栏有「日 / 周 / 月 / 年」四模式：

- **周（桌面）**：`WeekGridView` —— 7 列 × 24 小时时间网格；事件可 pointer 拖拽换日/换时（30 分钟吸附、幽灵卡、全天 chip 拖拽）；点空白槽位带时刻打开创建弹窗。
- **日**：仍是独立的 `DayView` **扁平任务列表**（dashed 空态 + 「改期」弹层），**没有**时间轴、**不能**在网格上拖到某一时刻、点空白也不带具体时刻（只有整页「添加任务或倒数日」按钮，落到零点再回落 09:00）。

用户从「周」切到「日」时期望看到「放大成一列的同一套日历」，实际却掉进另一种交互。手机周视图降级议程（M06）应继续复用列表版 `DayView`，不要拆掉。

代码锚点（实盘）：

- `apps/web/components/tasks/task-month-view.tsx`
  - `WeekGridView`（约 L117+）：硬编码 `grid-cols-7`、`countdownsInRange(..., days[0], days[6])` —— 不能直接喂单日。
  - `mode === "day"` 分支（约 L1133）：渲染列表 `DayView`。
  - 手机 `mode === "week"` 的 `md:hidden` 议程仍用 `DayView`（保留）。
- `apps/web/app/(main)/tasks/calendar/page.tsx`：`onDateClick` / `onUpdateTaskSchedule` / `CalendarAddDialog`（已支持网格带入的非零时刻）。
- 纯函数已导出可测：`layoutDayTimedEvents`、`snapMinutes`、`weekDaysOf` 等；`task-month-view.test.ts`。
- 设计约束：`docs/design/page-specs.md` 待办日历行（拖动失败回滚语义已有 toast；本轮不重做乐观补丁）；`docs/ui-change-guide.md`（日历无页内搜索例外保持）。

## 目标行为

1. **日模式**（所有断点）：用与周视图同一套时间网格渲染 **单列**（`days = [selectedDate]`），含：
   - 全天/跨天条 + 倒数日 chip；
   - 24h 时间轴与定时事件卡；
   - 拖拽改期（换时刻；单列无换日，行为仍走既有 `onUpdateTaskSchedule`）；
   - 点空白槽位 → `onDateClick(带时分的 Date)` → 现有 `CalendarAddDialog`；
   - 保留顶栏「添加」类入口可选：若网格点击已够用，日模式可去掉或弱化列表版大虚线「添加」按钮（不要两套抢焦点；优先网格点击创建）。
2. **通用化 WeekGridView（或等价抽取）**：列数 = `days.length`（1 或 7）；倒数日范围用 `days[0]` … `days[days.length - 1]`；表头/幽灵卡标签在单列时仍正确（可用「周X」或月日，不要读 `days[6]`）。
3. **今天「此刻」指示线**（日与周网格共用）：当可见列包含「今天」时，在时间轴上画一条细的品牌色（或 destructive/muted 设计 token，**禁止新 UI 库**）水平线 + 可选小圆点；随墙钟可粗粒度刷新（例如每分钟 `setInterval`，组件卸载清掉）。非今天不画。
4. **默认滚动**：进入网格仍滚到约 7:00；若可见列含今天，优先滚到「此刻」附近（`nowMin * HOUR_HEIGHT / 60`），避免用户看不到当前时间线。
5. **不改**：月/年视图；手机周视图日期条 + 列表 `DayView`；`computeDragReschedule` / DB schema / RLS；任务详情路由；e2e 根选择器 `.organize-calendar-screen` 与模式切换按钮文案（日/周/月/年、议程）。

## 建议改动文件

- 必改：`apps/web/components/tasks/task-month-view.tsx`（WeekGridView 通用化、日模式接线、此刻线）
- 必改：`apps/web/components/tasks/task-month-view.test.ts`（单列范围、`layoutDayTimedEvents` 回归、若抽出 `nowIndicatorMinutes` / 可见范围辅助则单测）
- 可选：`apps/web/app/globals.css` 仅当需要日历网格此刻线的极少量 token 类（优先 Tailwind + 既有 CSS 变量）
- 一般不改：`calendar/page.tsx`（回调已够用）；若日模式去掉列表添加按钮则仅视图层

## 验收标准

- [ ] 桌面与手机：切到「日」，看到单列时间网格（非仅任务列表）。
- [ ] 日网格：拖拽定时事件改时刻后调用既有 `onUpdateTaskSchedule`；失败仍 toast「改期失败」（与周一致）。
- [ ] 日网格：点击空白槽位打开创建弹窗且时间预填为吸附后的时刻（非总是 09:00）。
- [ ] 周桌面网格：行为与视觉不回归（仍 7 列、拖拽、点空白创建）；手机周仍为日期条 + 列表议程。
- [ ] 含「今天」的日/周网格显示此刻线；不含今天不显示。
- [ ] `tsc` / `lint` / `vitest run` 本地全绿；新增/扩展单测覆盖单列边界（`days.length === 1` 时 countdown 范围与列 class 不崩）。
- [ ] 开 PR，CI 五项（verify / db-test / e2e-test / sw-e2e / collab-e2e）全绿后 squash 合并。

## 约束（硬）

- 只用现有 design tokens / 共享组件；不引入新 UI 库。
- 不重建编辑器；不碰笔记 TipTap / 画布 viewport 坐标与 CAS。
- 不改 `blockId` / document JSON / revision / queue / role RPC / ydoc 保存顺序。
- 不在日历祖先加 `transform` / `contain`（避免拖拽坐标偏移）。
- 保持 e2e 选择器（`.organize-calendar-screen` 等）；若改文案须同步更新测试。
- **不做**：事件底部拖拽改时长（resize duration）；月视图 HTML5 拖拽重写；乐观补丁大重构；API honesty；改 countdown API。
- 不 force push、不直推 master；不杀 3000/3200；不覆盖 clone。

## 推荐分支

`fix/calendar-day-time-grid-unity`
