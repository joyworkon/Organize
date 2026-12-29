# 日历：快速新建支持跨天全天任务（calendar-quick-create-multiday-allday-2026-10-22）

方向：功能 / 用户体验（日历）。一个 PR 做完。轮次：日历（上一任务 canvas-outline-page-reorder #507）。

## 现状问题（已在 master `231f135` 勘察确认）

用户在日历快速新建里勾「全天」或点月格新建后，想建「出差 周三–周五」这类**跨天全天**任务时做不到，只能建成单日全天，再拖拽改期。

根因在 `apps/web/components/tasks/calendar-quick-create.tsx`：

1. **保存时强制清空结束日**：`save()` 写死 `schedule_end_at: schedule.all_day ? null : schedule.schedule_end_at`（约 L126）。即便用户在 `TaskDatePopover` 里切到「区间」并选了结束日（popover 的 `apply` 已会把全天结束归一到当日 `23:59`），一点「添加」结束日就被抹掉。
2. **标签只显示单日**：`calendarScheduleLabel` 在 `all_day` 时固定 `` `${day} 全天` ``，跨天时看不到区间。
3. **校验漏了全天区间**：`scheduleError` 只在 `!all_day` 时检查结束晚于开始；全天跨天若结束早于开始没有提示。
4. **勾选「全天」不归一化**：Checkbox 只翻 `all_day` 布尔；打开全天时不会把开始归到 `00:00`、已有跨日结束归到结束日 `23:59`；关全天时也不会给默认 1 小时结束。
5. **占位预览只亮起点**：`createPreview` 虽会带上 `end`，但月视图格 / 日周全天行预览只按 `isSameDay(createPreview.start, day)` 画一条（`task-month-view.tsx` 约 L888、L2184、L2212），跨天时后面几天没有虚线占位。
6. **due_date 与详情不一致**：快速新建 `due_date` 恒等于开始；任务详情里是 `due_date: schedule_end_at || schedule_start_at`。跨天全天应对齐详情。

对照：`TaskDatePopover` / `TaskDatePicker` 已支持全天 + range；月/周全天连续条（#505）与拖拽改期已能展示/拖动跨天全天。缺的是**快速新建链路把结束日保住并让用户看得见**。

月视图空白格目前仍是单日点击新建（无跨日拖选），本任务**不强制**做月格拖选多日；优先修好 Popover 区间 + 保存 + 标签 + 预览。若顺手实现成本低，可加月格横向拖选多日打开全天快速新建（可选加分，写进 PROGRESS）。

## 目标行为（用户能感受到的）

1. 打开快速新建 → 勾「全天」→ 点日期行打开 `TaskDatePopover` → 切到区间、选结束日 → 添加：日历上出现**跨天全天连续条**（与 #505 一致），不是单日芯片。
2. 卡片上的日期文案对跨天全天显示类似「10月22日 – 10月24日 全天」（单日仍「10月22日 全天」）。
3. 创建卡打开期间，月视图 / 日周全天行对预览区间内的每一天（或一条连续占位）显示虚线预览，标题同步；取消后消失。
4. 勾选/取消「全天」：
   - 开：开始归一本地 `00:00`；若已有结束且日历日晚于开始，结束归一该日 `23:59`；若无跨日结束则 `schedule_end_at = null`（单日全天，与现有一致）。
   - 关：若当前无定时结束，给开始 + 60 分钟（与轻点网格新建一致）。
5. 保存失败回滚/保留输入的现有行为不回归；倒数日页签不改。
6. 单日全天、定时区间、拖选时间段新建、Enter 保存、Esc 取消、「更多选项」不回归。

## 建议改动面

- `apps/web/components/tasks/calendar-quick-create.tsx`
  - 去掉「全天必 `schedule_end_at: null`」；保存时：全天则 start→`00:00`，若结束日历日 > 开始则 end→该日 `23:59`，否则 `null`；`due_date` 用 `schedule_end_at || schedule_start_at`。
  - 修好 `calendarScheduleLabel`、全天 Checkbox 归一化、`scheduleError`（全天也校验结束日历日 ≥ 开始）。
  - `onPreviewChange` 在全天跨天时务必带上 `end`（已有逻辑，确认不被清空）。
- `apps/web/components/tasks/task-month-view.tsx`（及若共用的手机月壳）：全天 `createPreview` 按 `[start, end]` 日历日区间高亮/占位（日周全天行可画连续虚线或每列芯片，视觉清楚即可；不要破坏 #505 正式条布局）。
- 测试：
  - `calendar-quick-create.test.tsx`：全天 + 区间结束保存 payload 含非 null `schedule_end_at`；标签文案；勾选全天归一化；单日全天仍可 `end=null`。
  - 按需补 preview 组件测或 e2e 一条「快速新建跨天全天 → 月/周出现跨列条」。
- 不要改后端 schema / RPC；不要动 notes/canvas；不要重做 #502/#505/#506/#507。

## 界面约束

- 只用现有设计 token 与共享组件（TaskDatePopover、Checkbox、Popover）。
- 不改 blockId / document JSON / revision / 队列 / 角色 RPC / ydoc；不在编辑器/画布祖先加 transform/contain。
- 保持现有 e2e 选择器（`data-calendar-create-preview` 等）；必要时同步改测试。

## 验收标准

- 本地 tsc / lint（零警告）/ 相关 vitest 全过；相关 e2e 过。
- 用户路径：全天 + Popover 区间 → 添加 → master 上可见跨天全天条；DB/插入 payload 的 `schedule_end_at` 非 null 且落在结束日。
- 单日全天、定时创建、#505 连续条展示与拖拽不回归。
- CI 五项（verify、db-test、e2e-test、sw-e2e、collab-e2e）全绿后 squash 合并。
