# 日历日/周时间网格：重叠定时块折叠为 +N（calendar-timed-overlap-fold-2026-10-22）

> 执行 Agent：Codex gpt-6.1-sol（普通复杂度）
> 方向：功能 / 界面统一 / 用户体验（**日历**）。一个 PR 做完。
> 仓库：`/Users/k/Documents/ZCode/Organize`。基线：master `eedc756`（#513 已合并）。

## 现状问题（已查代码）

日/周时间网格（`TimeGridView` in `apps/web/components/tasks/task-month-view.tsx`）已有 `layoutDayTimedEvents`（约 L202–251）：重叠定时任务按贪心分列（`lane` / `lanes`），渲染时按 `width: calc(100/lanes%)` 并排。

但与**全天行 / 月格**不同：

| 区域 | 上限 | 溢出 |
|------|------|------|
| 全天行跨天条 / 月格泳道 | `MAX_SPAN_LANES = 3`（`apps/web/lib/tasks/calendar-allday-layout.ts`） | 折叠为每列 `+N`，`MonthDayPopover` 列出全部 |
| 定时时间网格 | **无上限** | 4、5、6… 个重叠会议各占越来越窄的一条，周视图一列宽约 1/7 屏时标题几乎不可读 |

用户在忙碌的一天里只能看到一堆细条，没法点开被挤没的会议，也没有「还有 N 个」提示——而同屏全天行已经有成熟的 +N 模式。这是半截交互：分列算法做了，折叠与弹层没收口。

相关锚点：
- `layoutDayTimedEvents` / `WeekTimedEvent`：`task-month-view.tsx` ~L192–251
- 定时块渲染：同文件 ~L1210–1280（`width`/`left` 按 `ev.lanes`/`ev.lane`）
- 全天折叠参考：`layoutSpanSegments` + `MonthDayPopover`（~L1490+）+ `hiddenByCol`
- 新建高亮：`createdId` 在全天布局里会临时换进可见泳道（`calendar-allday-layout.ts` ~L135）

## 目标行为（用户能感受到的）

1. **可见泳道上限**：日/周时间网格同一重叠簇最多显示 `MAX_TIMED_LANES` 条（建议 **3**，与 `MAX_SPAN_LANES` 对齐；日视图单列较宽也可同为 3，保持口径一致）。超出的定时块不画窄条，改为该簇区域出现 **`+N`** 入口。
2. **`+N` 弹层**：点击列出该重叠簇内**全部**定时任务（含已可见与被折叠），展示时间标签 + 标题 + 完成勾选；点一项打开现有 peek（`onTaskClick`）；右键/长按走现有日历任务菜单（若弹层经 portal，需像 `MonthDayPopover` 一样显式上报 context menu）。弹层样式复用共享 `Popover`/`Button` 与 `MonthDayPopover` 视觉节奏（标题栏、列表行、勾选）。
3. **布局算法**：在 `layoutDayTimedEvents` 之上（或扩展其返回值）产出：
   - `visible: WeekTimedEvent[]`（`lane < maxLanes`，且 `lanes` 字段改为可见列数 `min(原 lanes, maxLanes)`，避免宽度仍按未折叠总数算）
   - `overflowClusters: { dayKey, startMin, endMin, hiddenCount, tasks: TaskWithTags[] }[]`（每个重叠簇一个；`+N` 定位用簇的时间范围垂直居中或贴在簇顶右侧）
   - 刚创建的 `createdId` 若落在折叠集合，临时换进可见泳道（对齐全天行逻辑），避免新建反馈藏在 +N 后。
4. **交互不回归**：可见块的拖拽改期、边缘 resize、空白拖选新建、此刻线、全天行、键盘 ⌥↑↓、右键菜单、完成勾选、peek、Esc 取消均保持。被折叠的块只能通过弹层打开/操作，不参与网格拖拽。
5. **空闲日无变化**：无重叠或重叠 ≤ 上限时，外观与现在完全一致（默认用户首屏不变）。

## 改哪些文件（best-effort）

- `apps/web/components/tasks/task-month-view.tsx`（`layoutDayTimedEvents` 扩展或旁路折叠、TimeGridView 渲染 `+N`、可选抽 `TimedOverlapPopover`）
- 可选新建 `apps/web/lib/tasks/calendar-timed-layout.ts`（纯函数：折叠簇计算）+ `.test.ts`
- 扩展 `apps/web/components/tasks/task-month-view.test.ts`（或新测）：3 条内不折叠、4 条折叠 +1、簇时间范围、createdId 提升可见
- 组件/指针测：可选 `time-grid-overlap.pointer.test.tsx` 或扩展现有 time-grid 测（点 +N 打开弹层、点列表项触发 onTaskClick）
- 新增 e2e：`apps/web/e2e/calendar-timed-overlap.spec.ts`（周或日视图造 4 个同日同时段任务 → 见 +N → 打开弹层能点到第 4 个）
- 一般不改：`calendar/page.tsx` 回调签名、DB/RLS、全天 `MAX_SPAN_LANES` 本身

## UI 约束

- 只用现有 design tokens + 共享组件（`Popover`/`Button`/`CalendarTaskCheckbox`）；不引入新 UI 库。
- 不在编辑器/画布/日历祖先加 `transform` / `contain`。
- 保持现有 e2e 选择器（`.organize-calendar-screen`、日/周/月/年文案、`data-calendar-task-id` 等）；新增 `+N` 自带稳定 `aria-label` / `data-testid`（如 `data-timed-overlap-more`）。
- 不改 blockId / document JSON / revision / queue / role RPC / ydoc 保存顺序；不碰笔记、画布。

## 验收标准

- [ ] 日与周时间网格：同一时段叠 ≥4 个定时任务时，只见最多 3 条块 + `+N`；点 `+N` 弹层列出全部，点标题开 peek。
- [ ] 重叠 ≤3 时与改前一致；深浅色下 `+N` 与弹层可读。
- [ ] 拖拽/resize/拖选新建/此刻线/全天行/右键/勾选/键盘无回归。
- [ ] 新建任务若本应被折叠，短暂出现在可见泳道（或等价可见反馈）。
- [ ] 单测覆盖折叠边界；相关 e2e 通过。
- [ ] 本地 `tsc` / `lint`（零警告）/ `vitest` 全过；PR CI 五项（verify、db-test、e2e-test、sw-e2e、collab-e2e）全绿后 squash 合并。
- [ ] PR 描述先写用户能感受到的变化。

## 不做

- 工作时间淡化 / 筛选标签优先级（另开任务）
- 改全天行 MAX_LANES 数值或月格折叠算法
- 自动「冲突检测」警告文案（本轮只做折叠可读性）
- API/加载诚实性；表结构 / RLS

## 推荐分支

`feat/calendar-timed-overlap-fold`
