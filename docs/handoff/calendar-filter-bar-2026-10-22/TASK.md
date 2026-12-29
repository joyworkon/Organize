# 日历：按标签 / 优先级 / 关键词筛选

方向：功能 / 用户体验（日历）。一个 PR 做完。轮次：日历（上一任务 canvas-free-item-lock #521 → master `64d6efd`）。

## 用户能感受到的变化（目标）

日历工具栏多一个「筛选」入口：可以按**标签**（多选）、**优先级**（高/中/低，多选）和**关键词**（标题/描述包含）只看自己关心的任务。筛选生效时按钮上显示已启用的条件数，日历上方出现一行可逐个移除的条件 chip 和「清除筛选」；筛选后某个视图范围内一个任务都没有时，给出“当前筛选下没有任务”的轻提示和清除按钮，而不是一片空白让人误以为数据丢了。筛选条件按用户记住，刷新/切视图后仍在。

## 现状问题（已在 master `64d6efd` 勘察确认）

1. 日历页 `apps/web/app/(main)/tasks/calendar/page.tsx` 只按侧栏 scope（全部/今天/最近7天/清单/已完成）和「显示」选项（`lib/tasks/calendar-view-options.ts`：showCompleted / showCountdowns / weekStart / showWeekends）过滤，`filterCalendarTasks` 只认 showCompleted。
2. 没有按标签、优先级、关键词缩小日历的方式；任务多的时候月/周视图很拥挤，用户只能去列表页搜索。
3. `TaskWithTags` 已带 `tags`，`Task.priority` 为 `"high" | "medium" | "low"`，数据已足够，不需要后端改动。

近期已交付且不要重做：#517 未排期托盘、#514 重叠折叠、#511 拖选新建跨天全天、#508 快速新建跨天、#505 全天横条、#502 移动端、#499 右键菜单、#496 就地完成+显示选项、#493 快速新建、#490 移动月视图、#487 重复投影、#484 全天/定时互转；此刻红线已存在。

## 目标行为

### A. 纯函数（新建 `apps/web/lib/tasks/calendar-filters.ts` + 单测）
- `CalendarTaskFilter = { tagIds: string[]; priorities: TaskPriority[]; query: string }`，默认全空 = 不筛选（老用户首屏不变）。
- `applyCalendarTaskFilter(tasks, filter)`：标签为「任一命中」（OR），优先级 OR，关键词对标题（及描述，若字段存在）做大小写不敏感、去首尾空白的包含匹配；三类条件之间 AND。重复投影与子任务按源任务口径一致（投影继承源的 tags/priority）。
- `activeCalendarFilterCount(filter)`、`isCalendarFilterActive(filter)`。
- 持久化：沿用 calendar-view-options 的 localStorage per-user 模式（新 key，如 `organize:calendar-filters:<userId>`），parse 校验非法值整体作废；**关键词不持久化**也可以（PROGRESS 写清选择），标签/优先级持久化。已删除的标签 id 在加载时剔除。

### B. 接线
- `page.tsx` 在 `filterCalendarTasks` 之后再套 `applyCalendarTaskFilter`，作用于月/周/日/年视图与移动端月视图议程。
- 未排期托盘：同样套用筛选（与日历口径一致），托盘标题计数随之变化。
- 倒数日不受标签/优先级影响（仍只受 showCountdowns 控制）。
- 快速新建出的任务若不满足当前筛选：仍创建成功，并 toast「已创建，但被当前筛选隐藏」带「清除筛选」操作（不要让新任务"凭空消失"）。

### C. UI（只用现有 token 与共享组件）
- 工具栏在「日历显示选项」旁加「筛选」按钮（`aria-label="筛选日历任务"`，图标用 `@/components/icons` 里已有的 Filter/ListFilter 类图标，没有就复用现有导出），有条件时显示数字徽标。
- 弹层/下拉：关键词输入框（`aria-label="按关键词筛选"`）、优先级三个可切换项、标签多选列表（使用用户已有标签，带现有标签颜色样式）、「清除筛选」。可用现有 Popover/DropdownMenu 组件。
- 生效时日历上方一行条件 chip（每个可 × 移除，`aria-label="移除筛选条件 …"`）+「清除筛选」；不得遮挡时间网格或挤压造成横向滚动；窄屏可折叠为一行可横向滚动。
- 空结果提示：当前可见范围无任务且筛选生效时，显示轻提示（非弹窗），含「清除筛选」。
- 键盘：弹层内可 Tab 操作、Esc 关闭；不与现有日历快捷键（d/w/m/y、t 等）冲突，输入框聚焦时不触发日历快捷键。

### D. 非目标
- 不改后端/RPC/数据库、不加新 npm 依赖、不做保存的「智能视图」、不改侧栏 scope 语义、不改任务列表页搜索。
- 不改 revision/队列/角色 RPC；不在日历祖先加 transform/contain；保持现有 e2e 选择器。

## 建议改动面
- 新：`apps/web/lib/tasks/calendar-filters.ts`（+ `.test.ts`）、`apps/web/components/tasks/calendar-filter-bar.tsx`（+ 测试）
- 改：`apps/web/app/(main)/tasks/calendar/page.tsx`、`apps/web/components/tasks/task-month-view.tsx`（工具栏插槽，尽量通过 props 注入，少动内部）、`calendar-mobile-month.tsx`（如需）、`calendar-unscheduled-tray.tsx`（计数）
- e2e：新增 `apps/web/e2e/calendar-filter.spec.ts`

## 验收标准
1. 单测覆盖：OR/AND 组合、关键词大小写与空白、空筛选恒等、持久化 parse 非法值、删除标签剔除、投影继承。
2. e2e：按标签筛选后只剩匹配任务；chip 移除恢复；清除筛选恢复；刷新后标签/优先级筛选仍在；空结果提示出现并可清除。
3. tsc / lint（零警告）/ 全量 vitest 通过；既有日历 e2e 不回归。
4. 截图目视：桌面月/周视图与窄屏下工具栏、chip 行无遮挡、无横向溢出。
