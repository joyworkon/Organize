# 任务：日历日/周时间网格「按住拖选时间段新建」+ 添加对话框补「结束时间」与样式统一

> 执行 Agent：Codex（ChatGPT App CLI 0.163，模型 **gpt-6-astra**——日历网格 pointer 交互，按规则用最强档）
> 难度：中高（复用 TimeGridView 已有 pointer capture / 吸附 15 分钟 / 幽灵反馈；新增空白处拖选范围；对话框补结束时间）
> 规划：Organize 接力看护 / 五狗；方向：笔记 / 构思画布 / **日历** UX

仓库：`/Users/k/Documents/ZCode/Organize`。基线：master（`4349ccd` / 合并 #464，以 `git pull` 后最新为准）。只做下面这一件事，不要扩大范围。

## 现状问题（用户能感受到）

`/tasks/calendar` 桌面「日 / 周」视图（`TimeGridView`）：

- 已有：拖任务块改时间（#459）、拖底边改时长、点空白格打开「添加」对话框并带上点到的时刻（`timeGridSlotMinutes`）。
- **缺口 1：不能「按住拖出一段时间」来新建**。主流日历（Google/Apple/飞书）在空白处按住往下拖就能框出 9:00–10:30，松手直接建这段时间的任务；Organize 只能点一下得到一个起点，任务没有结束时间（`schedule_end_at: null`），落到网格上只是默认高度，想要时长还得建完再去拖底边。
- **缺口 2：添加对话框（`CalendarAddDialog`，`apps/web/app/(main)/tasks/calendar/page.tsx`）没有结束时间**，只有「全天 / 时间 / 重复」，`schedule_end_at` 恒为 `null`。
- **缺口 3：对话框视觉不统一**：「任务 / 倒数日」切换是手写 `<button>` + 模板字符串 class，无 `aria-pressed`/焦点环；「重复」是裸 `<select>`（`rounded-md border bg-transparent`），与共享 `Input`/`Button` 的高度、圆角、焦点环不一致。

代码锚点（HEAD `4349ccd`）：

- `apps/web/components/tasks/task-month-view.tsx`
  - 常量 `HOUR_HEIGHT = 56`、`SNAP_MIN`、`snapMinutes`、`timeGridSlotMinutes`（约 L48–82）。
  - `TimeGridView`（约 L159+）：`drag` 状态、`startTimedDrag`/`startChipDrag`、`moveDrag`/`endDrag`、幽灵块（约 L590–630，带「周X HH:MM」标签）、`movedRef`。
  - 列容器 `onClick` → `onDateClick(new Date(..., slot))`（约 L515–535）。
- `apps/web/app/(main)/tasks/calendar/page.tsx`：`CalendarAddDialog`（L42–175，`date` prop、`time` state、payload `schedule_end_at: null`）；`onDateClick={(date) => setAddDate(date)}`（约 L296）。
- 共享组件：`components/ui/button.tsx`、`input.tsx`、`select.tsx`、`checkbox.tsx`、`dialog.tsx`。
- 单测：`apps/web/components/tasks/task-month-view.test.ts`。
- e2e：`.organize-calendar-screen`、「日/周/月/年」「议程」文案（`apps/web/e2e/ui-adoption.spec.ts`）——保持。

## 目标行为

1. **空白处拖选新建（仅桌面日/周 TimeGridView 的定时区，不含全天行）**：
   - 在列的空白处（不是任务块、不是 resize 手柄）`pointerdown`（主键）→ `setPointerCapture`；`pointermove` 按 15 分钟吸附计算 `[startMin, endMin)`，支持向上或向下拖（起点取 min、终点取 max），最短 15 分钟，夹在 0–1440 内；只在**同一列（同一天）**内选，不跨天。
   - 拖动中画一块选区幽灵（沿用现有幽灵样式：`border-dashed` / `bg-primary/10` 一类既有 token），块内显示「09:00 – 10:30」。
   - 松手：若确实拖出了范围（移动超过一个吸附格）→ 打开添加对话框，**起止都预填**；若几乎没动 → 保持现有「点一下」行为（起点 = 点到的格，结束默认起点 + 60 分钟）。两种情况只开一次对话框，不能和列的 `onClick` 双触发（拖选结束后抑制随后的 click，参考月视图 `suppressMonthClickRef` 做法）。
   - `Esc` 或 `pointercancel` 取消选区。拖已有任务块 / 底边 resize 行为完全不变。
   - 抽出纯函数便于单测，例如 `timeGridRangeFromOffsets(startOffsetY, currentOffsetY): { startMin, endMin }`（含反向拖、最短 15 分钟、上下界夹紧）。
2. **回调**：把 `onDateClick?: (date: Date) => void` 扩成 `onDateClick?: (date: Date, end?: Date) => void`（第二参可选，月/年/议程调用点不变），或新增等价的可选 prop——二选一，保持现有调用兼容。`calendar/page.tsx` 用 `{ start, end }` 状态喂对话框。
3. **添加对话框补结束时间**：
   - 「任务」tab 非全天时显示「开始」「结束」两个 `type="time"` 的共享 `Input`；从网格进来预填起止；从月视图日期点进来（零点）开始回落 09:00、结束 10:00。
   - 结束 ≤ 开始时：给出行内提示（如「结束时间需晚于开始时间」）并禁用「添加」，或自动顺延——选一种并在 PR 说明；不允许写入 end ≤ start。
   - payload：`schedule_start_at` = 开始，`schedule_end_at` = 结束（全天时仍按现有逻辑 `null`），`due_date` 维持现状（= 开始）。不改表结构、不改 RLS。
   - 建好后网格上该任务按起止高度显示（`layoutDayTimedEvents` 已按 end 计算，确认即可）。
4. **对话框样式统一**：
   - 「任务 / 倒数日」切换改为共享 `Button`（`variant` 用 secondary/ghost 一类既有变体，或沿用 `bg-muted p-1` 分段容器 + Button），加 `aria-pressed`，键盘焦点环可见。
   - 「重复」改用共享 `select.tsx`（若它是 Radix Select 且接入成本合理）或至少让原生 select 用与 `Input` 一致的高度/圆角/边框/焦点环 token；不引入新库。
   - 其余字段间距与 `DialogContent` 现有规范一致；深色模式正常。

## 不做

- 月视图 / 年视图 / 手机议程的交互（只要第二参兼容不报错即可）；全天行拖选；跨天拖选。
- 顶栏「日/周/月/年」和翻页按钮统一（可另开任务）。
- 编辑已有任务的对话框；重复规则扩展；倒数日字段。
- API/加载诚实性；`computeDragReschedule` 语义；DB/RLS。

## 建议改动文件

- 必改：`apps/web/components/tasks/task-month-view.tsx`（拖选新建 + 纯函数）
- 必改：`apps/web/app/(main)/tasks/calendar/page.tsx`（对话框起止时间 + 样式统一 + 状态改 start/end）
- 必改：`apps/web/components/tasks/task-month-view.test.ts`（范围纯函数：正向/反向/最短/夹紧）
- 可选：对话框起止校验抽纯函数并加单测；极少量 globals.css（优先 Tailwind + 既有变量）

## 验收标准

- [ ] 桌面周/日视图：空白处按住从 9:00 拖到 10:30 松手 → 弹出添加对话框，开始 09:00、结束 10:30；添加后网格上出现对应高度的任务块。
- [ ] 反向（从下往上）拖也正确；拖动中有选区幽灵和时间标签；Esc 可取消。
- [ ] 轻点空白仍打开对话框（结束默认 +1 小时），且不会开两次。
- [ ] 拖已有任务改期、底边改时长、点任务进详情均无回归；月视图、手机议程无回归。
- [ ] 对话框：结束 ≤ 开始不能提交；「任务/倒数日」切换有 aria-pressed 与焦点环；「重复」控件与输入框风格一致；深浅色正常。
- [ ] `tsc` / `lint` / `vitest run` 本地全绿；新增单测覆盖范围纯函数边界。
- [ ] 开 PR（描述写清视觉/交互变化），CI 五项（verify / db-test / e2e-test / sw-e2e / collab-e2e）全绿后 squash 合并。

## 约束（硬）

- 只用现有 design tokens / 共享组件；不引入新 UI 库 / DnD 库。
- 不在日历祖先加 `transform` / `contain`（避免 pointer 坐标偏移）。
- 不改 blockId / document JSON / revision / queue / role RPC / ydoc 保存顺序；不碰笔记、画布。
- 保持 e2e 选择器与「日/周/月/年」「议程」文案；若改动影响现有 e2e，同步改测试。
- 不 force push、不直推 master；不杀 3000/3200；不覆盖 clone。

## 推荐分支

`feat/calendar-time-grid-drag-create`
