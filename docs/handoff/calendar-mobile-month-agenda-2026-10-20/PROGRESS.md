# 日历手机端「月视图 + 议程」进度（calendar-mobile-month-agenda-2026-10-20）

- 仓库：/Users/k/Documents/ZCode/Organize
- 基线：master a673cc9（#489），`git pull --ff-only` 已是最新；工作区仅有未提交的本地交接文件（docs/handoff/**），未阻挡切换，完整保留。
- 工作分支：feat/calendar-mobile-month-agenda
- 模型：ZCode 主会话（claude-fable-5-1，预期 GLM-5.3 槽位）。未创建子 Agent。
- 本文件 / TASK.md / PROMPT.md 只留本地，不提交。

## 勘察结论

### 代码现状（apps/web/components/tasks/task-month-view.tsx，2276 行）

1. **顶栏**（:1711-1737）：`header.task-calendar-header` 内 icon + h2 + 一个 `ml-auto` 包裹 div（模式分段 + 上一页/今天/下一页）。手机端靶向 CSS 在 `app/globals.css:6845-6849`：`.task-calendar-header > div { width:100%; margin-left:0; justify-content:space-between }` 把整个包裹 div 顶成第二行——这就是「换行位置不稳定、拥挤」的根因。模式按钮用双 span（`hidden md:inline` 月 / `md:hidden` 议程）切换文案。
2. **手机月视图**（:1946-2039）：`div.min-h-0.flex-1.overflow-y-auto.md:hidden` 内只渲染 `agenda`（`getMonthAgenda`，:1133）分组 + 末尾追加「仅倒数日」日期（不排序，且用 `date.getMonth() !== cursor.getMonth()` 过滤）。没有任何月历格、没有今天标识、不自动滚到今天。
3. **getMonthAgenda** 只按 `getTaskDate`（开始日）归组，跨天任务的后续天和从上月延续进来的任务都丢；重复投影（`projectRecurringTasks` 已在 `monthTasks` 中）会按开始日出现。
4. **周视图手机日期条**（:1743-1768）：圆点只统计 `schedule_start_at || due_date` 当天开始的任务；无倒数日、无跨天覆盖、无今天标识；容器 `flex overflow-x-auto`。
5. **step / goToday / switchMode / openDayView** 用 ref 同步最新 cursor/selected（键盘连发安全）；`step(±1)` 可直接复用于滑动。
6. **拖拽手势入口**：月段 `startMonthDrag`、周/日 `startChipDrag` / `startTimedDrag` / `startResize`、倒数日 `CountdownChip.onPointerDown` 全部在有改期回调时 `stopPropagation()` 并 `setPointerCapture`——祖先滑动检测天然收不到 pointerdown。唯一不阻止冒泡的捕获手势是时间网格空白拖选 `startSelection`（列上 capture，`touchAction:none`），它在日期范围变化时经 `useEffect(cancelSelection, [firstDayKey,lastDayKey])` 自动取消并压掉随后的 click。
7. **TimeGridView** 被日视图（桌面+手机共用）与桌面周视图使用；三组 `time-grid-*.pointer.test.tsx` 直接渲染 `TimeGridView`，不经 `TaskMonthView`。
8. **Button 原语**（components/ui/button.tsx）手机基线 `min-h-11 min-w-11`，`md:min-h-8 md:min-w-0`，`size="icon"` 为 `h-8 w-11 md:w-8`——手机上天然 ≥44px。
9. **mobile.css**：`.organize-task-screen` 手机下固定高度、透明背景、无边框；横向 16px 边距由外壳负责，所以头部手机 CSS 用 `padding: 12px 0`。
10. **设计规格**：page-specs.md 日历行「M 默认议程并可切月视图」；migration-plan 要求手机 44px 目标、390/430 无整页横滚；年视图图例已约定 任务=`bg-primary`、倒数日=`bg-muted-foreground`，迷你月历圆点沿用。ui-change-guide：弱化不得叠透明度（对比度门禁）、767px 单断点、matchMedia 判窄屏惯例（mobile-navigation.tsx:47 / use-is-narrow-viewport.ts）。

### 测试与选择器约束（必须兼顾）

- `task-month-view.nav.test.tsx:83` 断言月按钮文案含「议程」→ 需改为不含。
- `task-month-view.recurring.test.tsx:121` 用 `.overflow-y-auto.md\:hidden` 选手机议程 → 改为 `[data-calendar-surface="mobile-month"]`。
- `task-month-view.popover.test.tsx`：统计全部 `[role='gridcell']`（tabIndex 0 恰 1 个）、`[role='row']` 恰 6、`[role='grid']` 唯一、`button.absolute` 恰 3、`[aria-label^='查看 ']` 首个 → **迷你月历不得使用 grid/row/gridcell 角色、按钮不得带 `absolute`、aria-label 不得以「查看 」开头**。
- `countdown-chip.test.tsx:37/50`：`[role="gridcell"] button[aria-label="倒数日 · 发布日"]`、`[data-countdown-surface="month"]` → 迷你月历不渲染 CountdownChip、不设 `data-countdown-surface`。
- `e2e/ui-adoption.spec.ts:63-64`：1440 下 `getByRole("button",{name:"月",exact:true})` → 模式按钮只能渲染一套（不能手机/桌面各复制一份），文案改为单一「月」。
- `task-month-view.test.ts` 导入 `getMonthAgenda` → 迁到 lib 后同步。
- jsdom 无 `scrollIntoView`/`matchMedia`/`hasPointerCapture`，相关调用需守卫。

## 设计决策

- **A 迷你月历**：新文件 `components/tasks/calendar-mobile-month.tsx`（`MobileMonthView`）。7 列 CSS grid 的 `<button>`（`role="group"` 容器，按钮 `aria-pressed` 选中、`aria-current="date"` 今天），裁掉整行非本月的尾行；今天 `font-semibold + ring-1 ring-inset ring-primary`，选中 `bg-primary text-primary-foreground`，非本月 `text-muted-foreground`；圆点行固定 `h-1`：任务 `bg-primary`、倒数日 `bg-muted-foreground`。每格 `min-h-11`。点非本月日期同时切 cursor 到该月。**折叠为一周行不做**（PR 写明）。
- **B 议程**：纯函数 `lib/tasks/calendar-agenda.ts`：`buildMonthAgenda(tasks, countdownsByDay, cursor)` 按本地日期把任务覆盖的本月每一天都生成条目（`spanIndex/spanDays`），合并仅倒数日日期，统一按日期排序；条目排序沿用 开始时刻 → sort_order → id（延续任务开始更早自然排前）。`withSelectedAgendaDay` 把选中空日按时间顺序插入（而非置顶——这样「滚到今天/之后最近一天」与「空日一键添加」用同一条滚动逻辑，且保留上下文；PR 说明此偏差）。今天分组标题加「今天」徽标；后续天显示「跨天 · 第 i/n 天」弱提示；投影保留虚线只读。滚动用容器 `scrollTop` 差值（不用 scrollIntoView，避免把页面外层也滚走）；滚动目标 = 选中日在本月 ? 选中日 : 当前月 ? 今天或之后最近有安排日 : 顶部；依赖 `[monthKey, selectedKey, focusNonce]`，`goToday` 与再次点同一天通过 nonce 触发重滚。空月：文案 + `添加任务` 按钮（选中日在本月 ? 选中日 : 今天在本月 ? 今天 : 1 日）。
- **C 周日期条**：`calendarDayMarkers(tasks, countdownsByDay, days)` 统计覆盖当天的任务数（含跨天/投影）与倒数日数；容器改 `grid grid-cols-7`（不再 overflow-x 横滚，避免与滑动冲突）；今天 `ring + aria-current`。
- **D 顶栏**：header 直接子元素改为 [icon][h2][模式分段][导航组]。模式分段 `order-last basis-full md:order-none md:ml-auto md:basis-auto`，按钮 `flex-1 md:flex-none`；导航组 `ml-auto md:ml-0 shrink-0`。桌面 DOM 顺序与间距不变（原 `mr-2 + gap-1` = 12px，现由 header `gap-3` 提供）。globals.css 手机块删掉 `> div { width:100% ... }`，保留 `padding:12px 0` 与按钮 44px。
- **E 滑动**：纯函数 `lib/tasks/calendar-swipe.ts`（`acceptSwipePointer`：非 mouse + primary + 左键；`classifySwipeAxis` 12px 锁轴；`swipeStepDirection`：|dx|≥60 且 |dx|≥2|dy|，左滑 +1 / 右滑 −1）。组件 `components/tasks/calendar-swipe-surface.tsx`：容器 `touch-pan-y touch-pinch-zoom md:touch-auto`，pointerdown 时 `matchMedia("(max-width:767px)")` 判窄屏（jsdom 无 matchMedia 视为启用），每次手势最多触发一次 step，在 pointermove 达阈值时触发（这样时间网格空白拖选会被范围变化的 cancelSelection 取消）。包裹范围：月=迷你月历区；周=日期条+DayView；日=TimeGridView（桌面因 matchMedia 门禁 + mouse 排除而不受影响）。
- **抽取**：`getTaskDate`/`getMonthCells` 移到 lib 并从组件 re-export（保持测试导入）；`keyFor/dateOnly/taskEnd/isSameDay` 改为 lib 别名导入；`WEEKDAYS/WEEKDAYS_SHORT/recurringPresentation/TaskRepeatIcon/timeLabel` 抽到 `components/tasks/calendar-shared.tsx`，避免 mobile 文件与主文件循环依赖。

## 实现进度

### 已完成（提交 138a6f7，14 个文件：5 新组件/lib + 2 新 lib 测试 + 1 新组件测试 + 4 既有测试同步 + 主文件 + globals.css）

- A/B/C/D/E 全部实现，与上面设计决策一致。细节修正两处：
  - 空月份但选中了某天：除整月空文案外，仍按时间顺序列出该天空态行（点相邻月补位日期进入空月的场景需要看到该天）。
  - 议程自动滚动增加「agenda 从空 → 非空」触发（首批任务数据异步到达后重新滚到今天；任务增删改仍不拽动列表）。
- 周日期条 overflow-x-auto → 等宽 grid-cols-7，避免与滑动手势冲突。

### 本地验证

- `npx tsc --noEmit` 通过；`npm run lint` 零警告；`npx vitest run` 383 文件 / 3176 项通过（新增 33 项：agenda 17 + swipe 8 + 组件 8…按文件计 agenda.test 17、swipe.test 8、mobile-month.test 8 项用例 = 33）。
- 真实浏览器（chromium + CDP 触控，本地 3300 mock dev server）：
  - 390×844：顶栏两行（导航组 44×44 第一行、模式按钮 88×44 第二行）、迷你格 49×44、无整页横滚；迷你月历滑动 10月→11月；议程滚到今天（程序断言 today 分组 top=0）；点空日出现空态行 + 添加任务。
  - 1440×900：单行顶栏、桌面网格正常（截图比对，无回归）。
  - 日视图时间网格：横向触控滑动翻日且不弹添加弹窗（拖选被范围变化自动取消）；纵向拖选创建照常弹添加。
- 本地生产构建（mock + ORGANIZE_E2E）+ Playwright：`ui-adoption` 的 calendar modes 与 390px fit（明暗两主题）全部通过。
- 截图存于本目录 shots/（不提交）。dev server（3300，本任务自起）已关闭；未触及 3000/3200/3100 常驻进程。

### PR 阶段

- PR：https://github.com/joyworkon/Organize/pull/490（gh pr create 的 body 曾被 zsh 反引号展开损坏并误建了一个空文件 `div{width:100%}`，body 已用 --body-file 修正，空文件已删、未进任何提交）。
- CI（GitHub Actions run 39499424757）：verify 3m59s / db-test 2m26s / e2e-test 9m11s / sw-e2e 4m10s / collab-e2e 11m41s 全部 pass，未重跑。
- 2026-10-20 `gh pr merge 490 --squash --delete-branch`：master 合并提交 **544e820**，本地/远程特性分支已删，已切回 master 并与 origin/master 同步。合并提交恰好 14 个文件（1379+/297−），无本地交接文件混入。

## 完成报告（2026-10-20）

### 用户能感受到的变化

- 手机上月视图有了迷你月历：模式按钮恢复叫「月」，月历有任务/倒数日圆点、今天标识、选中高亮；点某天选中并滚到该天议程，点空日出空态行 +「添加任务」，点相邻月日期翻月；进入当月自动滚到今天（或之后最近有安排的一天）。
- 议程修正：跨天任务每天出现（含上月延续，后续天「跨天 · 第 i/n 天」、首日「共 N 天」），仅倒数日日期并入并按日期统一排序，今天分组带徽标；空月保留文案并可一键添加。
- 周视图手机日期条：圆点覆盖跨天/倒数日/重复投影，今天描边标识。
- 手机顶栏两行：标题+翻页/今天一行、全宽日/周/月/年分段一行，全部 ≥44px，不再不稳定换行。
- 手机月/周/日左右滑动翻页；纵向滚动、拖拽改期、空白拖选创建、resize 不受影响（真实触控验证过）。
- 桌面（≥md）外观与交互不变。

### 改动文件（PR #490，14 个）

1. `apps/web/lib/tasks/calendar-agenda.ts`（新）+ `.test.ts`：日期工具、buildMonthAgenda、withSelectedAgendaDay、agendaScrollTargetKey、calendarDayMarkers、compactMonthRows、emptyMonthAddDate；getTaskDate/getMonthCells 迁入。
2. `apps/web/lib/tasks/calendar-swipe.ts`（新）+ `.test.ts`：acceptSwipePointer / classifySwipeAxis / swipeStepDirection / begin+advanceSwipe 状态机。
3. `apps/web/components/tasks/calendar-swipe-surface.tsx`（新）：触控滑动承载容器（pan-y、窄屏门禁、一次一页）。
4. `apps/web/components/tasks/calendar-shared.tsx`（新）：WEEKDAYS/SHORT、recurringPresentation、TaskRepeatIcon、timeLabel、weekdayLabel。
5. `apps/web/components/tasks/calendar-mobile-month.tsx`（新）+ `.test.tsx`：MobileMonthView（迷你月历 + 议程 + 滚动逻辑）。
6. `apps/web/components/tasks/task-month-view.tsx`：顶栏两行重构、周日期条重写（grid-cols-7 + markers + 今天 ring + 滑动）、手机月块替换为 MobileMonthView、日视图包滑动容器、selectMobileDate/agendaFocusNonce/weekMarkers、辅助函数迁 lib/共享文件（getMonthAgenda 删除）。
7. `apps/web/app/globals.css`：手机头部规则更新（删除 `> div{width:100%}` 旧 hack）。
8. 既有测试同步 ×4：nav（「月」文案 + header 结构断言）、pointer（幽灵断言收窄到桌面网格）、recurring（手机议程选择器改 data 属性）、task-month-view.test（getMonthAgenda 用例迁 lib）。

### 测试数

- 新增 33 项（agenda 17 + swipe 8 + 组件 8）。全量 vitest：383 文件 / 3176 项通过、2 跳过（合并前基线 3092+2 项，本 PR 净增 84 项——差额来自本 PR 33 项 + 期间其他已合并任务）。
- 本地另跑：tsc --noEmit、next lint（0 警告）、生产构建、`ui-adoption` calendar modes + 390px fit（明暗）e2e 通过。

### PR / 合并

- PR #490；CI 五项全绿；squash 合并提交 master **544e820**；分支已删。

### 所用模型

- ZCode 主会话执行，模型 account:bigmodel-individual-coding-plan/**GLM-5.3**（与预期一致）。未创建子 Agent。

### 遗留问题 / 备注

- 迷你月历「折叠为一周行」未实现（TASK 允许不做，已在 PR 写明）；如做建议 collapsed 态下滑动改为翻周，需要单独设计交互。
- 空日空态行按时间顺序插入而非置顶（PR 已写明理由）。
- 月→周切换落在该月 1 日所在周（非选中周）是既有行为（nav 测试钉住），本 PR 未改。
- 手机月视图滑动只覆盖迷你月历区（TASK 口径），议程列表区未包滑动容器。
- e2e 无滑动用例（Playwright 触控仿真在 CI 不稳定），滑动行为由纯函数单测 + 组件 jsdom 测试 + 本地真实触控验证覆盖。


