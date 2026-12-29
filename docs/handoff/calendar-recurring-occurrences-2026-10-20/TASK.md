# 任务：日历——重复任务在月/周/日视图显示后续发生（calendar-recurring-occurrences-2026-10-20）

方向：日历功能缺口（Kode 2026-10-19：重点笔记、构思画布、日历；任务要用户能明显感受到）。接在全天↔定时跨区拖拽（#484）、倒数日拖改期、任务速览面板之后。

## 现状问题（已初步查代码，执行时请再核实）
1. 日历只在重复任务**当前这一次**的日期上画它：`apps/web/components/tasks/task-month-view.tsx`（约 2245 行）里没有任何重复展开逻辑（grep `occurrence` 只命中倒数日的 `annualOccurrenceDate`）。用户把「每周一例会」设成每周重复后，翻到下周/下月日历是空的，看不出这件事会重复发生——日历规划能力明显缺一块。
2. 快捷创建弹窗（`app/(main)/tasks/calendar/page.tsx` 的 `CalendarAddDialog`）可以选重复（daily/weekly/monthly/yearly，interval 1），创建后日历上却只出现一次，用户会以为重复没生效。
3. 倒数日已经按年展开显示（`annualOccurrenceDate`），任务没有，同一个日历两种行为不统一。
4. 重复推进规则在 `apps/web/lib/tasks/recurrence.ts`（`nextOccurrence` + `clampMonthEnd`，与 DB `complete_recurring_task` 对齐）；完成一次后 DB 会生成/推进下一次（见 `lib/tasks/recurring.ts` 的 `requestNextRecurringTask`）。请先确认数据加载：日历页拉任务是否按可见日期区间过滤——若是，起始日早于可见区间的重复任务可能根本没被拉下来，需要在不改表结构的前提下补上（例如额外拉 `recurrence_rule is not null` 且未完成的任务），写进 PROGRESS。

## 目标行为
### A. 预测发生（只读投影）
- 对未完成、`recurrence_rule` 非空的任务，在当前可见区间（月视图 6 周格 / 周 / 日 / 移动端议程）里，按 `recurrence_rule.frequency`（与 `interval`，若有）从当前这一次往后推算出后续发生，作为**虚拟发生**渲染：
  - 全天任务 → 全天芯片 / 月格芯片；定时任务 → 时间网格定时块（保留原时长、参与现有 lane 重叠布局）。
  - 只往后推，不往前补；遇到 `until`/`count` 一类字段（若类型里有）要尊重；设一个安全上限（例如单任务最多展开到可见区间末尾且不超过 ~400 次）防止 daily 在年视图里爆炸。年视图若有任务圆点/计数，可只计数或不展开——选一种写进 PROGRESS。
  - 月末/闰日规则必须复用 `recurrence.ts`（`nextOccurrence` + `clampMonthEnd`），不要另写一套日期推进；如需按原始日推进以避免 31→28→28 漂移，可在 recurrence.ts 里加纯函数（例如 `occurrencesBetween(start, rule, rangeStart, rangeEnd, limit)`）并单测。
- 视觉：虚拟发生用现有 token 做「弱化」样式（例如降低不透明度 / 虚线描边）+ 一个小的重复图标（用项目里已有的 lucide 图标，如 `Repeat`），真实这一次也加同一个重复图标，让用户一眼看出是重复任务。不要新 UI 库。
- 无障碍：虚拟发生的 aria-label 带「重复 · 预计 M月D日」之类说明。

### B. 交互
- 点击虚拟发生：打开该**源任务**的现有速览/详情（与点击真实任务同一路径），可在面板里提示「这是重复任务的后续发生，修改会作用于整个系列」（文案简短）。
- 虚拟发生**不可拖拽改期、不可 resize**（指针按下不进入拖拽，`touchAction`/光标保持普通）；键盘导航（`lib/tasks/calendar-keyboard.ts`）若会把焦点移到芯片上，虚拟发生可聚焦但回车只打开源任务。
- 真实这一次的拖拽、resize、全天↔定时转换、拖选新建、倒数日拖拽全部不回归。
- 勾选完成仍只作用于真实这一次（现有逻辑），虚拟发生不显示完成勾选框或勾选被禁用。

### C. 纯函数 + 测试
- 展开函数单测：daily/weekly/monthly（含 1/31 起始）/yearly（含 2/29 起始）、interval>1（若支持）、区间裁剪、上限、已完成任务不展开、非重复任务不展开、定时任务保留时长。
- 组件测：月视图下周格出现虚拟发生且带重复图标；虚拟发生 pointerdown + move 不触发改期回调；点击虚拟发生调用打开源任务的回调。

## 改哪些文件（预计）
- `apps/web/lib/tasks/recurrence.ts`（+ `recurrence.test.ts`）或新增 `lib/tasks/recurring-occurrences.ts`(+test)
- `apps/web/components/tasks/task-month-view.tsx`（月/周/日/议程渲染虚拟发生、禁用拖拽、重复图标）
- `apps/web/app/(main)/tasks/calendar/page.tsx`（仅当需要补拉重复任务或接线打开源任务）
- 相关 `task-month-view*.test.ts(x)` / 新 pointer 测
- 如需样式：`apps/web/app/globals.css` 仅 token 级

## 约束
- 不改 tasks 表结构 / RLS / migration / `complete_recurring_task` 语义；虚拟发生**不写库**，纯前端投影。
- 只用现有设计 token 与共享组件；不引入新 UI 库；不改笔记/画布；不改 blockId/document JSON/revision/队列/角色 RPC/ydoc。
- 保持现有 e2e 选择器（虚拟发生用新的 data 属性如 `data-recurring-projection`，别复用会被现有 e2e 当成真实任务点击的选择器；若冲突同步改测试）。
- 不 force push、不直推 master；不杀 3000/3200；不覆盖 clone。PROGRESS.md 仅本地；开 PR 后不推纯文档提交。

## 验收标准
1. 新建一个每周重复的定时任务，翻到下周/下月：每周对应日对应时段出现弱化的虚拟发生，带重复图标；真实那一次也带重复图标。
2. 每月 31 号重复的任务在 2 月显示在 28/29 号、4 月显示在 30 号（与 recurrence.ts 规则一致）。
3. 虚拟发生拖不动、点击打开源任务；真实任务拖拽/resize/转换/新建/倒数日不回归。
4. 已完成或非重复任务不出现虚拟发生；daily 任务在月视图不卡顿（有上限）。
5. 本地 `npx tsc --noEmit`、`npm run lint`、`npx vitest run` 全过；开 PR，CI 五项全绿后 squash 合并。
