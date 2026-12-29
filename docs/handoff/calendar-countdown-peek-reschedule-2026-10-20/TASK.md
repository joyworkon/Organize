# 任务：日历——倒数日可点开、就地编辑/删除、拖拽改日期（calendar-countdown-peek-reschedule-2026-10-20）

方向：功能缺口 + 日历与倒数日联动（Kode 2026-10-19：重点笔记、构思画布、日历；任务要用户能明显感受到）。接在日历任务详情侧栏（#474）、月视图「+N」当天弹层（#477）之后：任务在日历里已经能点开、拖拽、改时间，但倒数日在日历上只是一个不能交互的小标签。

## 现状问题（已查代码）
1. **倒数日标签点不动**：`components/tasks/task-month-view.tsx` 的 `CountdownChip`（约 1265 行）只是一个带 `title` 的 `<span>`，在月视图格子、周/日视图全天行（约 764 行）、`MonthDayPopover` 当天弹层里都不能点，也不能用键盘聚焦。用户想看「还剩几天」、改名字或改日期，只能离开日历去 `/tasks/countdown` 页找。
2. **倒数日不能拖**：任务在月视图（`startMonthDrag`）和全天行（`startChipDrag`）都能拖到别的日期改期，倒数日不能。
3. **编辑表单两份**：日历快捷创建弹窗 `app/(main)/tasks/calendar/page.tsx` 的 `CalendarAddDialog` 倒数日页签，与 `app/(main)/tasks/countdown/page.tsx` 的编辑/添加弹窗各写一套字段（标题 / 目标日期 / 每年重复）。倒数日页删除还用原生 `window.confirm`（项目已有 `showConfirm`，见 `components/ui/prompt-dialog.tsx`）。

## 目标行为
### A. 点开倒数日 → 轻量查看/编辑弹层
- 日历里所有 `CountdownChip`（月格子、周/日全天行、当天弹层列表）改为可聚焦的按钮（保留现有视觉：`bg-muted`、Hourglass 图标、截断；加 `focus-visible` 环，与 `MONTH_CELL_FOCUS` 等现有焦点样式一致）。点击或 Enter/Space 打开一个 Popover（用现有 `components/ui/popover`），不触发格子的「新建」或拖选。
- 弹层显示：标题、目标日期（`formatCountdownDate`）、剩余天数（`countdownDisplay`：「还有 N 天 / 已过 N 天 / 今天」，与倒数日页文案一致）、每年重复时显示「每年重复」与本年度日期。
- 弹层按钮：「编辑」切到就地表单（标题、目标日期、每年重复），保存/取消；「删除」用 `showConfirm` 二次确认后移入垃圾箱（沿用倒数日页的逻辑：mock 后端走 update deleted_at，否则 `mutateTrash("countdown", [id], "soft_delete")`）；「在倒数日页打开」链接到 `/tasks/countdown`。
- 保存/删除成功后 toast，并派发 `organize:countdown-changed`（日历与倒数日页都会重载）；失败 toast 且弹层保留输入。Esc 关闭弹层，焦点回到原标签。

### B. 拖拽倒数日改日期
- 月视图格子和周/日全天行里的倒数日标签可用指针拖到另一天（复用现有 pointer 拖拽模式与落点高亮，不用 HTML5 drag；`touchAction` 与任务标签一致；移动不足阈值视为点击，打开 A 的弹层）。
- 不重复的倒数日：`target_date` 改为落点日期（本地日期字符串，不经 ISO 转换）。每年重复的倒数日：保留原年份，只改月/日（2 月 29 日落到非闰年按现有 `annualOccurrenceDate` 语义处理，写清规则并测）。
- 乐观更新：拖完立刻显示在新日期；保存失败回滚并 toast。Esc 取消拖拽。
- 把「落点日期 → 新 target_date」写成纯函数（如 `lib/tasks/countdown.ts` 里的 `rescheduleCountdownTarget`），补单测。

### C. 表单统一
- 抽出共享的倒数日表单组件（如 `components/tasks/countdown-form-fields.tsx` 或 `countdown-form-dialog.tsx`），倒数日页的添加/编辑弹窗、日历快捷创建弹窗的倒数日页签、A 的就地编辑都用它，字段、校验（标题必填、日期 `YYYY-MM-DD`）、文案一致。
- 倒数日页删除改用 `showConfirm`，不再用 `window.confirm`。

## 改哪些文件（预计）
- `apps/web/components/tasks/task-month-view.tsx`（CountdownChip、月格/全天行拖拽、弹层接入；新增回调 props，如 `onUpdateCountdown` / `onDeleteCountdown` 或让弹层自行调用）
- `apps/web/app/(main)/tasks/calendar/page.tsx`（把倒数日更新/删除接到 TaskMonthView，乐观更新 countdowns 状态）
- `apps/web/app/(main)/tasks/countdown/page.tsx`（共享表单、showConfirm）
- `apps/web/lib/tasks/countdown.ts`（纯函数）+ 测试
- 新增共享表单组件；可新增 `countdown-chip` / 弹层组件文件，避免 task-month-view.tsx 继续膨胀
- 相关测试：`task-month-view.*.test.tsx`、`app/(main)/tasks/calendar/page.test.tsx` 按需补

## 约束
- 只用现有设计 token 与共享组件（Button、Popover、Input、Checkbox、Dialog、showConfirm），不引入新 UI 库。
- 不改 `countdown_days` 表结构、RLS、trash API；不改任务拖拽/resize/拖选现有行为；保持现有 e2e 选择器。
- 不改 blockId / document JSON / revision / 保存队列 / 角色 RPC / ydoc 保存顺序；不在编辑器/画布祖先加 transform/contain。

## 验收标准
1. 在月视图、周视图全天行、日视图全天行、「+N」当天弹层里点倒数日都会打开查看弹层，显示剩余天数；键盘 Tab 能聚焦、Enter 打开、Esc 关闭回焦点。
2. 弹层里能改标题/日期/每年重复并保存，日历和倒数日页都同步；删除有应用内确认，删除后标签消失、垃圾箱可见。
3. 倒数日可拖到另一天，松手即生效，失败回滚；短距离点按仍是打开弹层；每年重复的保留年份。
4. 倒数日页、日历快捷创建、就地编辑三处表单一致；倒数日页不再有 `window.confirm`。
5. 纯函数单测 + 组件测试覆盖：点击开弹层、编辑保存、删除确认、拖拽落点计算与回滚、点击 vs 拖拽阈值。
6. 本地 `npx tsc --noEmit`、`npm run lint`、`npx vitest run`（apps/web）全过；CI 五项全绿后 squash 合并。
