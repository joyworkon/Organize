# 日历：桌面端「日程」列表视图（calendar-desktop-agenda-view）

## 现状问题
- 桌面日历（apps/web/components/tasks/task-month-view.tsx）只有 日 / 周 / 月 / 年 四种模式（`CalendarMode = "day" | "week" | "month" | "year"`）。
- 想一眼看「接下来要做什么」时，只能在周/月格子里扫，跨周就得翻页；任务多时月格里还被折叠成「+N」。
- 手机端已有按天分组的议程（calendar-mobile-month.tsx + lib/tasks/calendar-agenda.ts 的 buildMonthAgenda 等），桌面没有对应的列表视图。

## 目标行为
1. 在模式切换（日/周/月/年）里新增「日程」模式（建议放在「年」之前或之后，保持现有按钮选择器不变），键盘快捷键 `a`（与现有 d/w/m/y 同一套 runCalendarNav 机制；若 `a` 冲突就选一个不冲突的键并在帮助/提示里同步）。
2. 日程视图：从 cursor 所在日（「今天」按钮时为今天）开始，按天分组列出任务（包含跨天任务在每个覆盖日出现或只在起始日出现并显示「第 n/总 天」——二选一，与手机议程口径一致优先）、全天与定时任务（定时显示时间段，全天显示「全天」）、倒数日（若显示选项开启）、重复任务的展开实例（与现有 recurring occurrences 投影一致）。
3. 每组表头：日期 + 星期 + 「今天/明天」相对标注；今天组高亮（只用现有 token）。空日不显示；整个范围为空时显示友好空状态并提供「新建任务」入口。
4. 范围：默认显示 cursor 起 30 天；底部「加载更多」再扩 30 天；上一页/下一页按钮按 30 天平移；标题显示范围（如「10月22日 – 11月20日」）。
5. 交互一致：点击条目打开现有任务 peek 面板（与其他模式同一 selectedTask / ?task= 参数）；行内勾选完成（复用 #496 的完成切换与「隐藏已完成」显示选项）；右键/长按/键盘菜单复用 calendar-task-menu（改期、完成、复制、删除）；筛选栏（#522 calendar-filter-bar / lib/tasks/calendar-filters.ts）同样生效。
6. 逾期且未完成的任务在日程视图顶部单独一组「已逾期」（可折叠），方便补救。
7. 记住用户上次选择的模式（若现有已有模式持久化机制就沿用，没有则不新增持久化）。

## 改哪些文件（参考，按实际代码调整）
- apps/web/components/tasks/task-month-view.tsx：CalendarMode 加 "agenda"，模式按钮、快捷键、标题、导航步长、渲染分支。建议把视图本体拆到新组件 apps/web/components/tasks/calendar-desktop-agenda.tsx，避免 task-month-view.tsx 继续膨胀。
- apps/web/lib/tasks/calendar-agenda.ts：抽出/新增纯函数 buildRangeAgenda(tasks, countdowns, start, days, options) 与逾期分组，配 vitest 单测（跨天、重复实例、DST、隐藏已完成、筛选后为空）。
- calendar-keyboard.ts / calendar-view-options.ts / calendarAddDate 等如需支持 "agenda" 模式同步改，并补测试。
- 新增 e2e：apps/web/e2e/calendar-agenda-view.spec.ts（切到日程、分组顺序、点击打开 peek、勾选完成、加载更多、筛选生效、逾期分组）。

## 约束
- 只用现有设计 token 和共享组件（DESIGN.md、docs/ui-change-guide.md）；视觉与手机议程、月视图卡片风格统一。
- 不改任务数据结构/API/角色 RPC；不在日历祖先加 transform/contain；保持现有 e2e 选择器（必要时同步改测试）。
- 一个 PR 能做完。

## 验收标准
- 桌面日历出现「日程」模式，快捷键可切换，上一页/下一页/今天/加载更多正确。
- 分组、排序（全天在前、定时按开始时间）、相对日期标注、逾期分组正确。
- peek、勾选完成、右键菜单、筛选、隐藏已完成在日程视图都可用。
- 其他四种模式行为不变，现有日历 e2e 全过。
- tsc、lint、vitest 全过；新增 e2e 过；明暗主题截图人工核对。
