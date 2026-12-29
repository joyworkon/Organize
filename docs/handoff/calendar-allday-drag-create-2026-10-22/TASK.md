> **续做说明（2026-10-22 ~04:02 Asia/Shanghai）**：Codex gpt-6.1-sol 勘察后撞 usage limit，无代码提交。见同目录 HANDOFF.md。现由 ZCode GLM-5.3 从 master `4f0285b` / 分支 `feat/calendar-allday-drag-create` 继续实现。

# 日历：月格 / 全天行拖选新建跨天全天（calendar-allday-drag-create-2026-10-22）

方向：功能 / 用户体验（日历）。一个 PR 做完。轮次：日历（上一任务 canvas-free-sticky-notes #510；master `4f0285b41f1d3292b26e7cbf4d51b18c264efa1b`）。

## 现状问题（已在 master `4f0285b` 勘察确认）

#508 已修好快速新建「全天 + 日期弹层区间」保存与跨天预览，但**用手在格子上拖出多日**仍然做不到。用户建「出差 周三–周五」仍须：点一天 → 打开卡 → 再进日期弹层改结束日。Google / Apple 日历的常见手势缺失。

具体缺口（代码）：

1. **桌面月视图只有单击新建**（`task-month-view.tsx` 月格 `role="gridcell"` 约 L2180）：`onClick` → `onDateClick(date, undefined, anchor)`，无 pointer 拖选多日。拖动只用于已有任务改期（`startMonthDrag`）。#508 TASK/PROGRESS 明确「可选月格拖选不在本次范围」。
2. **日/周时间网格全天行空白不能新建**：`TimeGridView` 全天行列（`data-countdown-surface="all-day"` 内各日列，约 L865–930）没有 `onClick` / `onPointerDown` 创建；只有定时区有 `startSelection`（15 分钟吸附拖选）。点全天行空白无反应。
3. **`initialCalendarSchedule` 把「带 end 的 range」一律当成定时**（`calendar-quick-create.tsx` 约 L59–67）：`allDay = !range.end && start 为零点`。测试也钉死了「有 end → all_day false」。因此即便月格拖出多日并传入 `end`，打开的快速新建会变成跨午夜的**定时**区间，而不是全天跨天——必须给 `CalendarCreateRange` 增加显式全天提示（或等价约定）并更新单测。

已有可复用资产（不要重做）：
- `onDateClick?: (date, end?, anchor?)`、`CalendarQuickCreate` 跨天全天保存/标签/预览（#508）
- 月/全天行 `createPreview` 区间高亮（#508）
- 定时区空白拖选状态机（`startSelection` / `moveSelection` / `endSelection` + `suppressCreateClickRef`）
- 月视图 pointer 改期（#462）、全天连续条（#505）、全天↔定时拖转换（#484）

手机：`md` 以下月视图是议程列表（`calendar-mobile-month.tsx`），本任务**不做**手机议程拖选；手机继续点「添加」/议程空日新建即可。

## 目标行为（用户能感受到的）

1. **桌面月视图**：在空白格子上按住左键横向（可跨周行）拖过多个日期 → 格子区间高亮 → 松手打开快速新建，默认**全天**且开始/结束覆盖拖选首尾日；卡片标签类似「10月22日 – 10月24日 全天」；创建卡打开期间预览占位盖住区间内各天（复用 #508 预览）。
2. **轻点月格空白**（未超过拖动阈值）：行为与现在一致——单日全天快速新建。
3. **桌面日/周全天行**：
   - 点空白列 → 该日单日全天快速新建（anchor 贴该列）。
   - 按住拖过相邻列（尊重隐藏周末后的列数）→ 跨天全天快速新建 + 拖选过程中的虚线/高亮反馈。
4. **不误触**：点日期数字按钮仍进日视图；拖已有任务条/芯片仍改期；点任务仍开 peek；+N 弹层、倒数日 chip、完成勾选、右键菜单不回归。拖选起点落在 `button` / 任务块 / checkbox 上不进入创建手势。
5. **Esc** 在拖选过程中取消选区（对齐定时区拖选若已有 Esc；至少松手前可取消或松手后创建卡 Esc 关闭）。
6. 定时区拖选新建、#508 Popover 区间全天、#505 连续条展示与拖动、手机议程添加**不回归**。

## 建议改动面

- `apps/web/components/tasks/calendar-quick-create.tsx`
  - 扩展 `CalendarCreateRange`：例如可选 `allDay?: boolean`（推荐显式字段，避免再靠「有无 end」猜）。
  - `initialCalendarSchedule`：若 `range.allDay === true`（或拖选多日零点区间约定），则 `all_day: true`，`schedule_start_at` 归一开始日 `00:00`，跨日则 `schedule_end_at` 结束日 `23:59`，同日则 `null`；**不得**把「月格/全天行拖选」变成定时任务。
  - 更新 `calendar-quick-create.test.tsx`：原「有 end → 非全天」保留给定时网格；新增「`allDay: true` + 跨日 end → 全天」断言。
- `apps/web/components/tasks/task-month-view.tsx`
  - **Month grid**：为空白格增加 pointer 拖选状态（capture、moved 阈值约数 px、跨行命中 `elementFromPoint` / 单元格 map、选区高亮 class）。`end` 时 `onDateClick(startOfRange, endOfRange, anchor)` 且带全天标记（若 page 只收 Date，可约定 end 为结束日 23:59 并在 page/`CalendarCreateRange` 写入 `allDay: true`——推荐在 page 组装 range 时设 `allDay`，或让 `onDateClick` 增可选 options；选一种写清，保持现有两参调用兼容）。
  - **TimeGridView 全天行**：空白列 click → 单日全天；pointer 拖列 → 跨列全天；拖选预览可用 `bg-primary/10` / dashed bar，勿挡住正式全天条 pointer。
  - 抽出纯函数更好测：例如 `monthDragCreateRange(startDate, endDate)`、`allDayColumnsFromPoints(...)` 放到 `lib/tasks/calendar-agenda.ts` 或新建 `calendar-drag-create.ts`。
- `apps/web/app/(main)/tasks/calendar/page.tsx`：组装 `setAddRange` 时透传 `allDay`（若接口扩展）。
- 测试：
  - vitest：拖选 range 归一、单日 vs 跨日、隐藏周末列索引、`initialCalendarSchedule` 全天分支。
  - e2e（桌面）：月视图拖 3 日 → 快速新建为全天区间 → 保存后出现跨天条；全天行拖两列同理；原有 `calendar-quick-create*` / `calendar-allday-span` / 月拖改期不挂。
- **不要改**：后端 schema/RPC、notes/canvas、blockId/document JSON/revision/队列/角色/ydoc；手机议程结构；年视图钻取；已有 e2e 根选择器（`.organize-calendar-screen`、`data-calendar-surface="month"`、模式文案）。

## 界面约束

- 只用现有设计 token 与共享组件（快速新建 Popover、Button 等）；不要新 UI 库。
- 不在编辑器/画布祖先加 `transform` / `contain`。
- 保持或同步更新 e2e 选择器；新建可用 `data-calendar-drag-create` / `data-calendar-create-preview` 等。

## 验收标准

- [ ] 桌面月视图拖选 ≥2 日 → 快速新建默认全天跨天；保存后月/周出现 #505 风格连续条。
- [ ] 桌面日/周全天行：单击空白 = 单日全天；拖多列 = 跨天全天。
- [ ] 轻点月格、定时区拖选、任务拖改期、日期数字进日视图、peek、右键、完成勾选不回归。
- [ ] 本地 tsc / lint（零警告）/ 相关 vitest 全过；相关 e2e 过。
- [ ] CI 五项（verify、db-test、e2e-test、sw-e2e、collab-e2e）全绿后 squash 合并。
