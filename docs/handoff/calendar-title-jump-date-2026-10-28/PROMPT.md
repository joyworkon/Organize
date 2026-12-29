立刻 ExitPlanMode（若在计划模式），直接执行，不要只写计划。

你在 /Users/k/Documents/ZCode/Organize 做本地接力任务：**日历标题点选跳转日期**。
完整说明见同目录 TASK.md。先读 TASK.md、`apps/web/components/tasks/task-month-view.tsx` 顶栏与快捷键、`calendar-mobile-month.tsx` 迷你月历、`lib/tasks/calendar-view-options.ts`、`lib/tasks/calendar-agenda.ts` 的 `calendarDayMarkers` / `monthCellsForView`，再实现。

要求：
1. 从 master 拉最新，建分支 `feat/calendar-title-jump-date`。
2. 按 TASK.md 实现：点标题打开迷你月历跳转；`g` 快捷键；五模式落点正确；尊重周起始/周末；桌面 Popover、手机 Dialog。
3. 只用现有设计 token 与共享组件；不改 schema/RPC/队列；不破坏现有 e2e 选择器。
4. 本地验证：`tsc --noEmit`、lint 零警告、相关 vitest；补单测与 e2e。
5. 开 PR，等 CI 五项（verify、db-test、e2e-test、sw-e2e、collab-e2e）全绿后 squash 合并。不 force push、不直推 master。不杀 3000/3200 端口进程；不覆盖 clone。开 PR 后不要再推只改文档/PROGRESS 的提交。PROGRESS.md 只留本地。合并切回 master 若被未提交文件挡住先 stash 再恢复。
6. 额度约 3% 前写 HANDOFF.md + RESUME-PROMPT.md 并停手。
7. 完成后在本目录更新 PROGRESS.md（本地），日志里用中文写清：用户能感受到的变化、PR 链接、合并提交、验证结果。

开始做吧。
