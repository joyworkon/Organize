# 日历手机端选中日与「添加」默认日期对齐（calendar-mobile-add-selection-sync-2026-10-21）

方向：功能 / 界面统一 / 用户体验（日历）。一个 PR 做完。已知遗留：手机月视图「添加」快速新建默认日期不是今天。

## 现状问题（已在 master cf2602a 勘察确认）

1. **手机底栏「添加待办」在日历页没有今天**：`mobileCreateAction("/tasks/calendar")` 返回 `{ mode: "task", label: "添加待办" }`（`apps/web/lib/navigation/mobile.ts`），底栏按钮派发 `organize:quick-add`（`mobile-navigation.tsx`）。`QuickAdd.openPanel`（`apps/web/components/quick-add.tsx`）用 `quickAddDueDate(scope === "today"|"upcoming" ? scope : "all")`；日历 URL 通常没有 today/upcoming scope，于是 `quickAddDueDate("all")` 返回 **null**，新建任务**没有截止日期/排期**，用户以为会落到「今天」。
2. **日历页 FAB 绕过日历快速新建**：同页已有 `CalendarQuickCreate`（点格子/议程「添加任务」/快捷键 n），会带正确日期并显示占位预览；底栏却走全局 QuickAdd，体验割裂，且看不到日历上的占位。
3. **手机月视图选中日与议程滚动目标脱节**：进入当月时议程滚到今天（`agendaScrollTargetKey`），但 `selectedDate` 可能仍是上周/上月留下的日子；`emptyMonthAddDate` 优先用本月内的 `selected`，于是空月/空态「添加任务」可能落到非今天。翻月（`step` 在 month 模式）只改 `cursor`、不更新 `selectedDate`，加重错位。
4. **月→周切换落在月初所在周**：`weekDays` 由 `cursor`（月模式固定为当月 1 日）算出；从月切到周时未把 `cursor` 对齐到 `selectedDate`，用户选中 21 号却跳到含 1 号的那一周（mobile-month-agenda PROGRESS 已记为既有行为，本任务一并修）。

## 目标行为（用户能感受到的）

A. **在 `/tasks/calendar` 手机底栏点「添加待办」**
   - 优先打开本页的 `CalendarQuickCreate`（与点议程空态/格子同一套弹层与占位预览），默认日期为：
     - 当前视图有明确选中日 → 该日（手机月=迷你月历/议程选中；周=日期条选中；日=当天）；
     - 否则若正在看「今天所在月/周/日」→ **今天**；
     - 否则 → 当前可见范围的代表日（当月 1 日 / 可见周第一天 / 日视图当日），并在实现里写清优先级。
   - 若技术上必须暂走 QuickAdd：至少把 due/排期默认成上述同一天（全天），且提示文案体现「将安排在今天/所选日」；但验收以打开 `CalendarQuickCreate` 为准。
B. **手机月视图选中与添加一致**
   - 进入当前月（含首次进入、点「今天」、从其他月滑回）时：`selectedDate` 同步为今天（或议程滚动目标日），迷你月历高亮与空态「添加任务」一致。
   - 用户点过迷你月历某天后，添加与 n 快捷键都用该日。
   - 翻月时：把选中日钳制进新月（同号，越界用月末）；离开本月再回来仍按上面「进入当前月」规则对齐今天。
C. **月 → 周**：切换后周视图落在 **选中日所在周**（`cursor`/`selectedDate` 对齐），桌面与手机一致；年→月等其它切换不无预期回归。
D. **桌面（≥md）**：格子拖选新建、键盘 n、右键菜单等行为不变；仅修上述选中/默认日逻辑时保持桌面外观。

## 涉及文件（预期，以实际为准）

- `apps/web/components/quick-add.tsx`、`apps/web/lib/navigation/mobile.ts`（日历路径的创建入口）
- `apps/web/app/(main)/tasks/calendar/page.tsx`（监听底栏事件或暴露选中日 → 打开 `CalendarQuickCreate`）
- `apps/web/components/tasks/task-month-view.tsx`（selectedDate / step / switchMode / 对外暴露当前选中日）
- `apps/web/components/tasks/calendar-mobile-month.tsx`、`apps/web/lib/tasks/calendar-agenda.ts`（emptyMonthAddDate / 进入当月对齐）
- 测试：`calendar-agenda.test.ts`、`calendar-mobile-month.test.tsx`、`task-month-view.nav.test.tsx`、`mobile.test.ts`、`quick-add` 相关测、必要时 e2e（390 宽日历添加）

## 约束

- 只用现有设计 token 与共享组件，不引入新 UI 库。
- 不改 tasks/countdown 表结构、RLS、migration；不改保存/改期 API 语义；不改 blockId/document JSON/revision/队列/角色 RPC/ydoc 顺序。
- 不在编辑器/画布祖先加 transform/contain；保持现有 e2e 选择器（必要时同步改测试）。
- 不 force push、不直推 master；不杀 3000/3200；不覆盖 clone；开 PR 后不要再推只改文档/PROGRESS 的提交；PROGRESS.md 只留本地。

## 验收标准

- 390 宽打开 `/tasks/calendar` 月视图：底栏「添加待办」弹出日历快速新建，默认日为今天（未另选日时）；迷你月历点 25 号后再点底栏/议程添加 → 默认 25 号；占位出现在对应日。
- 进入当月后迷你月历高亮今天；空月「添加任务」也是今天。
- 月视图选中 21 号再切「周」→ 落在含 21 号的那一周。
- 桌面拖选新建与 n 键行为不回归；现有右键菜单/完成勾选/滑动翻页不回归。
- 新增/更新单测覆盖：日历路径默认日、进入当月对齐 selectedDate、翻月钳制、月→周锚点；本地 tsc / lint（零警告）/ vitest；相关 e2e；CI 五项全绿后 squash 合并。
- PR 描述先写用户能感受到的变化，再写技术细节与视觉变化。
