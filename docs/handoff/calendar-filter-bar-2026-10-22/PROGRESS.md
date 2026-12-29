# PROGRESS — 日历筛选栏（calendar-filter-bar）

分支：`feat/calendar-filter-bar`（基于 master `64d6efd`，PR #521 之后）

## 状态

- [x] `lib/tasks/calendar-filters.ts` 纯函数 + 15 条单测通过
- [x] `components/tasks/calendar-filter-bar.tsx`（按钮+弹层 / chip 行 / 空结果提示）+ 6 条组件测试通过
- [x] 接线：`task-month-view.tsx`（chip 行插槽 + 可见范围空提示）、`calendar/page.tsx`（过滤链、托盘同口径、快速新建隐藏 toast）
- [x] e2e `calendar-filter.spec.ts` 3 条通过（标签筛选/chip/清除、AND 组合+刷新持久化、空结果提示）
- [x] `tsc --noEmit` 通过、`next lint --max-warnings 0` 通过、全量 `vitest run` 通过（440 文件）
- [x] 既有 8 个日历 e2e 回归（见下方验证记录）
- [x] **已合并**：PR #522，squash 合并提交 `186091e`（CI 五项全绿后合并，分支已删，本地 master 已同步）

## 设计决策

1. **持久化口径**：新 key `organize:calendar-filters:<userId>`，只持久化 `tagIds` + `priorities`；
   **关键词不持久化**（刷新后清空）——关键词属临时查找，标签/优先级才是「我常看的维度」，
   与 TASK「关键词不持久化也可以」一致。parse 非法值整体作废，模式照抄 calendar-view-options。
2. **已删标签剔除**：页面层在 `useTaskWorkspaceData` 的 `loading=false` 后用 `pruneCalendarTaskFilterTags`
   剔除并回写；加载中 tags 为空集合，不能误清。纯函数 `loadCalendarTaskFilter` 也支持可选 validTagIds 参数（单测覆盖）。
3. **过滤位置**：`page.tsx` 在 `filterCalendarTasks`（showCompleted）之后再套 `applyCalendarTaskFilter`，
   月/周/日/年 + 移动端月视图议程同源（`monthTasks` 由视图内部投影）。倒数日不经过该过滤。
4. **未排期托盘**：页面把 `applyCalendarTaskFilter(tasks, filter)` 的结果传给托盘/底部 sheet 与徽标计数，
   与日历同一口径；托盘自身的未排期判定与搜索不变。
5. **空结果提示**：可见范围（月 42 格 / 周 / 日 / 年相交）无任务且筛选生效时，
   `TaskMonthView` 在工具栏下方渲染 `CalendarFilterEmptyHint`（role=status，非弹窗）；
   年视图按任务起止与年份相交判断（与 YearView 的点标记同一口径，不投影重复规则）。
6. **chip 行**：渲染在工具栏正下方（`calendarFilterBar` 插槽），`overflow-x-auto` 单行横滚，
   不挤压网格、无新增祖先 transform/contain。每个 chip 一个 ×（`aria-label="移除筛选条件：…"`）。
7. **条件计数**：`tagIds.length + priorities.length + (query.trim() ? 1 : 0)`，与 chip 数一致。
8. **快速新建被筛掉**：`onTaskCreated` 检测新任务不满足当前筛选时 toast
   「已创建，但被当前筛选隐藏」+「清除筛选」动作（样式复用 undoToastAction 的按钮类名）。
9. **快捷键**：关键词输入框是原生 `<input>`，既有 use-hotkey 的 isTypingTarget 守卫保证
   d/w/m/y/t 不会在输入时触发；弹层 Esc 关闭由 Radix 提供，焦点还触发器（与「显示」菜单同模式）。
10. **既有测试适配**：`app/(main)/tasks/calendar/page.test.tsx` 的 `useTaskWorkspaceData` mock
    补 `tags: []`（真实 hook 恒返回 tags；mock 原来缺该字段导致 `tags.map` 炸）。

## 文件清单

- 新：`apps/web/lib/tasks/calendar-filters.ts`、`calendar-filters.test.ts`
- 新：`apps/web/components/tasks/calendar-filter-bar.tsx`、`calendar-filter-bar.test.tsx`
- 新：`apps/web/e2e/calendar-filter.spec.ts`
- 改：`apps/web/app/(main)/tasks/calendar/page.tsx`
- 改：`apps/web/components/tasks/task-month-view.tsx`（3 个可选 props + chip 行/提示渲染点）
- 改：`apps/web/app/(main)/tasks/calendar/page.test.tsx`（mock 补 tags 字段）

## 验证记录

- `npx tsc --noEmit` ✅
- `npx next lint --dir lib --dir components --dir app --max-warnings 0` ✅ 零警告
- `npx vitest run` ✅ 440 文件 3771 通过
- `npx playwright test e2e/calendar-filter.spec.ts` ✅ 3 通过
- 既有日历 e2e 8 个规格回归：✅ 29 条全过（allday-drag-create / allday-span / complete-toggle /
  quick-create / quick-create-multiday / task-menu / timed-overlap / unscheduled-tray）
- 截图目视（mock build + next start + Playwright）：桌面月/周视图 chip 行在工具栏下方不遮挡网格；
  窄屏 390 chip 行单行横滚，`scrollWidth - clientWidth = 0` 无横向溢出；筛选弹层在窄屏居中完整显示。

## 遗留 / 备注

- 关键词筛选不持久化（设计决策 1）；刷新后关键词 chip 不出现，e2e 已锁定该行为。
- 托盘内被筛掉的任务仍可经搜索框检索的范围同步缩小（同一过滤列表），属预期口径。
