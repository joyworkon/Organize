# 任务：日历——日/周视图全天 ↔ 定时相互拖拽转换（calendar-allday-timed-drag-convert-2026-10-20）

方向：功能缺口 + 日历拖拽改时间（Kode 2026-10-19：重点笔记、构思画布、日历；任务要用户能明显感受到）。接在时间网格拖选新建（#相关）、边缘 resize、全天芯片改日、倒数日拖改期（#480）之后：用户已经能在网格里拖定时任务改时段、在全天行拖全天任务改日期，但**不能把全天任务拖进时间轴变成定时，也不能把定时任务拖到全天行变成全天**——`endDrag` 里写死了 `all_day: Boolean(task.all_day)`。

## 现状问题（已查代码）
1. **拖拽不改 all_day**：`components/tasks/task-month-view.tsx` 的 `TimeGridView.endDrag`（约 492–530 行）无论从全天芯片还是定时块松手，都把 `all_day` 原样写回；全天拖动只改日期（`allDayChip` 分支 `slotMin` 恒 0），定时拖动只改列/槽位。
2. **没有跨区落点**：`startChipDrag` / `startTimedDrag`（命名以代码为准）各自锁定 `allDayChip: true|false`；`computeDragTarget` 对全天拖拽不读 Y 槽位，对定时拖拽也不检测指针是否进入全天条（`data-countdown-surface="all-day"` 那一行）。
3. **时长语义未定义**：全天→定时需要默认时长（常见 60 分钟）与落点吸附；定时→全天应把起止归一到落点日的本地日界（与现有全天任务展示一致），并保留跨天时长的合理处理（写清：单日定时→全天；跨天定时→全天跨多日或压成落点单日——选一种并测）。
4. **键盘路径缺失（可选加分）**：方向键微调已有 move/resize；本任务不强制键盘转换，但指针路径必须完整。

代码锚点：
- `apps/web/components/tasks/task-month-view.tsx`：`TimeGridView`、`WeekDragState`、`startChipDrag`、定时块 pointerDown、`endDrag`、`computeDragTarget`、ghost 占位。
- `apps/web/lib/tasks/reschedule.ts`：月历整段平移（可参考时长保留）；本任务建议新增纯函数如 `lib/tasks/allday-timed-convert.ts`（或扩 `reschedule.ts`）计算转换后的 `schedule_start_at` / `schedule_end_at` / `all_day`。
- 测试：`time-grid-create.pointer.test.tsx`、`time-grid-resize.pointer.test.tsx`、`task-month-view.test.ts` —— 增补跨区拖拽 pointer 测。
- 页面接线：`app/(main)/tasks/calendar/page.tsx` 的 `onUpdateTaskSchedule`（乐观更新若已有则复用）。

## 目标行为
### A. 全天 → 定时
- 从全天行拖起任务；指针进入下方时间网格并移动超过现有拖拽阈值后，ghost 变为定时块样式（高度按默认时长），落点列高亮与现有定时拖拽一致。
- 松手：`all_day: false`；`schedule_start_at` = 落点日 + 吸附后的 `slotMin`；`schedule_end_at` = start + **默认 60 分钟**（若产品已有「新建拖选最小时长」常量则复用，不要另写魔法数散落）。
- Esc / 未过阈值：取消或不改（与现有芯片点击打开详情行为一致：短距离仍是点击）。
- 失败：toast + 回滚乐观状态（与现有改期失败路径一致）。

### B. 定时 → 全天
- 从时间网格内定时块拖起（不要从 resize 热区开始；热区仍只 resize）；指针移入全天行区域并超过阈值后，ghost 变为全天芯片样式，目标列显示虚线占位（复用现有 `placeholderHere` 思路）。
- 松手：`all_day: true`；开始/结束按**落点日的本地日历日**归一（与当前全天芯片 `new Date(y,m,d)` 写法一致）。原定时若跨多日：默认把全天跨度设为「落点日起、保留原持续日历天数」（duration 按本地日差），若实现成本高可压成落点单日全天——**必须在 PROGRESS 写明选定规则并单测**。
- 与同列其它全天任务共存；不破坏倒数日拖拽（`CountdownChip` / `useCountdownInteractions`）。

### C. 同区拖拽回归
- 全天行内改日、时间网格内改列/时段、边缘 resize、拖选空白新建：行为与文案不回归。
- `all_day` 未变时不要无故改 timezone / recurrence_rule（继续原样传递）。

### D. 纯函数 + 测试
- 抽出「拖拽落点 + 原任务日程 → 新 schedule 字段」纯函数，覆盖：
  - 全天→定时（含吸附槽位、60 分钟时长）
  - 定时→全天（单日；跨天按选定规则）
  - 同区全天改日、同区定时改槽（可委托现有逻辑，或统一入口）
- Pointer 组件测：至少 1 条全天→网格、1 条网格→全天（可 jsdom + 合成 pointer，参考现有 `time-grid-*.pointer.test.tsx`）。

## 改哪些文件（预计）
- `apps/web/components/tasks/task-month-view.tsx`（跨区检测、ghost、endDrag）
- 新增或扩展 `apps/web/lib/tasks/*.ts` + `*.test.ts`
- `apps/web/components/tasks/time-grid-*.pointer.test.tsx` 或新文件
- 如需样式：`apps/web/app/globals.css` 仅补 token 级，不引入新库
- 一般不必改 `calendar/page.tsx`，除非乐观更新要区分 all_day 翻转

## 约束
- 只用现有设计 token 与共享组件；不引入新 UI 库。
- 不改 tasks 表结构 / RLS / recurrence 引擎语义（只更新已有 schedule 字段）；不改笔记/画布；不改 blockId/document JSON/revision/队列/角色 RPC/ydoc。
- 不在编辑器/画布祖先加 transform/contain；保持现有 e2e 选择器（若日历 e2e 有相关断言则同步）。
- 不 force push、不直推 master；不杀 3000/3200；不覆盖 clone。
- PROGRESS.md 仅本地；开 PR 后不推纯文档提交。

## 验收标准
1. 周视图与日视图：把全天任务拖进某小时松手后，任务出现在时间轴且详情/列表显示为非全天、时长约 1 小时。
2. 把定时任务拖到全天行松手后，任务出现在全天芯片行且 `all_day` 为真。
3. Esc 或未过阈值不改数据；改期失败回滚；倒数日与 resize 不回归。
4. 纯函数单测 + pointer 测通过；本地 `npx tsc --noEmit`、`npm run lint`、`npx vitest run` 全过。
5. 开 PR，CI 五项全绿后 squash 合并。

## 推荐分支
`feat/calendar-allday-timed-drag-convert`
