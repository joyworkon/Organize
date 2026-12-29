# 日历内就地查看/编辑任务（calendar-task-peek-panel）

## 用户能感受到的变化
在待办日历里点一个任务，不再跳走到 `/tasks/<id>` 整页；右侧滑出和「待办」列表页同款的任务详情面板（手机上为全屏/底部面板），可以直接改标题、勾完成、改日期时间、改优先级/清单、删除。日历停在原来的月/周/日/年视图和日期上，改动立刻反映在日历块上；关掉面板（✕ / Esc / 点日历空白）就回到原位。

## 现状问题（已勘察）
- `apps/web/app/(main)/tasks/calendar/page.tsx`：`onTaskClick={(task) => router.push(`/tasks/${task.id}`)}`，点任务即离开日历，返回后视图模式/日期可能丢失，来回跳很重。
- 「待办」列表页 `apps/web/app/(main)/tasks/page.tsx` 已有 `TaskInlineDetail`（`components/tasks/task-inline-detail.tsx`）右侧面板，用 `?task=<id>` 控制；其 `updateTask` 走 `lib/tasks/atomic-update.ts` 的 `applyTaskUpdate`（sync_version 乐观并发、离线入队、冲突 dead-letter、同任务串行队列、完成后 `requestNextRecurringTask`），`deleteTask` 为软删除（含离线）。
- 日历页自己的 `rescheduleTask` / `updateTaskSchedule` 直接 `supabase.from("tasks").update(...)`，绕过 sync_version——与列表页行为不一致。

## 目标行为
1. 日历里点击任务（月视图条、周/日时间网格块、全天行、手机议程项、年视图若有任务入口）→ 打开 `TaskInlineDetail` 面板，URL 写入 `?task=<id>`（用 `router.replace`/现有 URL 更新方式，保留 `scope`/`list` 等已有参数），刷新页面或从别处带 `?task=` 进来能直接打开；关闭清掉该参数。
2. 面板布局与列表页一致：桌面在日历右侧（日历区域收窄而不是被遮住，或与列表页同样的覆盖方式——以列表页现有做法为准），手机上占满/底部面板。不改 `TaskInlineDetail` 的内部结构，只在必要时给它加可选 prop。
3. 面板里的改动通过与列表页**同一套**更新/删除逻辑（sync_version、离线队列、冲突处理、重复任务续期、阻塞前置确认 `blockingPrerequisites`）。做法建议：把 `tasks/page.tsx` 中 `updateTaskInner`/`updateTask`/`deleteTask` 的可复用部分抽到 `lib/tasks/` 下的 hook（如 `useTaskMutations`），列表页和日历页都用它；列表页行为必须完全不变（现有测试全过）。若抽取风险太大，可在日历页用 `applyTaskUpdate` 等同一批底层函数实现等价逻辑，但须在 PR 描述中说明。
4. 日历页拖拽改期（`rescheduleTask`）和拉伸/时间编辑（`updateTaskSchedule`）也改走同一更新路径，带 expected sync_version，冲突时提示而不是静默覆盖；乐观更新后日历块立即移动，失败回滚。
5. 删除任务后面板关闭、日历上该块消失；完成任务后日历块显示已完成样式（现有 `line-through` 样式）。
6. 面板里「打开完整页面」之类的入口（`onOpenTask` / 现有链接）仍可跳到 `/tasks/<id>`。
7. 键盘：面板打开时 Esc 关闭面板；日历自身的 ←/→/t/d/w/m/y 快捷键（`lib/tasks/calendar-keyboard.ts`）在面板输入框聚焦时不得触发。

## 涉及文件（预计）
- `apps/web/app/(main)/tasks/calendar/page.tsx`（及 `page.test.tsx`）
- `apps/web/app/(main)/tasks/page.tsx`（仅抽取复用，不改行为）
- 新建 `apps/web/lib/tasks/use-task-mutations.ts`（或类似）+ 单测
- 可能少量：`components/tasks/task-month-view.tsx`（只为点击回调/快捷键守卫）、`lib/tasks/calendar-keyboard.ts`
- `lib/tasks/workspace.ts` 若需暴露 `lists`/`dependencies`/本地 setTasks 做乐观更新

## 约束
- 只用现有设计 token 和共享组件，不引入新 UI 库；不在编辑器/画布祖先加 transform/contain。
- 不改任务表结构、RPC、离线队列格式、sync_version 协议。
- 保持现有 e2e 选择器（必要时同步改测试）。

## 验收
- 日历四种视图点任务均开面板、不跳页；URL 有 `?task=`，刷新仍打开；关闭清参数且视图/日期不变。
- 面板内改标题/完成/日期/删除后日历立刻更新；冲突、离线行为与列表页一致。
- 拖拽改期走 sync_version 更新。
- 组件测试：日历页点任务打开面板（mock TaskMonthView 的 onTaskClick）、关闭清参数、更新调用新 hook；hook 单测覆盖 applied / conflict / offline / 失败回滚。
- `npx tsc --noEmit`、lint、`npx vitest run` 全过；CI 五项全绿后 squash 合并。
