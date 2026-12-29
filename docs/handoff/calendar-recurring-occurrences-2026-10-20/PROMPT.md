你是 Organize 仓库（/Users/k/Documents/ZCode/Organize）的执行 Agent。请完整执行 docs/handoff/calendar-recurring-occurrences-2026-10-20/TASK.md 里的任务，一直做到 PR 合并为止，不要只做计划就停。

所用模型：请在完成报告里写明实际模型 id（本任务按普通交互派发，预期 gpt-6.1-sol）。

步骤：
1. 读 TASK.md；`git checkout master && git pull --ff-only`；若被未提交文件挡住，先 `git stash`，切换后再 `git stash pop`。确认 master 含 `f961ea9`（#486）。新建分支 `feat/calendar-recurring-occurrences`。
2. 先读相关代码（`apps/web/components/tasks/task-month-view.tsx` 的月/周/日/议程渲染、lane 布局、startMonthDrag/startChipDrag/定时块 pointerDown/endDrag、倒数日 `annualOccurrenceDate`；`app/(main)/tasks/calendar/page.tsx` 的任务加载与 onUpdateTaskSchedule、打开速览面板路径；`lib/tasks/recurrence.ts`、`lib/tasks/recurring.ts`、`lib/tasks/calendar-keyboard.ts`；现有 `task-month-view*.test.*` 与 `time-grid-*.pointer.test.tsx`；日历相关 e2e），确认任务数据是否按区间加载，把勘察结论写到 docs/handoff/calendar-recurring-occurrences-2026-10-20/PROGRESS.md（PROGRESS.md 只留本地，不要提交）。
3. 实现 TASK.md 的目标行为（A 重复任务虚拟发生只读投影 + 重复图标；B 虚拟发生点击开源任务、不可拖拽/resize；C 展开纯函数单测 + 组件/pointer 测）。
4. 本地验证：在 apps/web 下跑 `npx tsc --noEmit`、`npm run lint`、`npx vitest run`，全过再提交。
5. 推分支、用 `gh pr create` 开 PR（描述先写用户能感受到的变化，再写技术细节和视觉变化）。之后**不要再推只改文档/PROGRESS 的提交**。
6. 用 `gh pr checks <PR号> --watch` 等 CI；五项全绿（verify / db-test / e2e-test / sw-e2e / collab-e2e）后 `gh pr merge <PR号> --squash --delete-branch`，切回 master 并 `git pull --ff-only`。CI 失败就修代码再推，直到全绿。
7. 最后在 PROGRESS.md 写完成报告：用户能感受到的变化、改动文件、测试数、PR 号、合并提交、所用模型、遗留问题。

硬性规则：
- 不 force push，不直推 master，CI 未全绿不合并。
- 不杀 3000/3200 端口的进程；不覆盖或重新 clone 仓库。
- 不改 blockId 规则 / document JSON 结构 / revision / 保存队列 / 角色 RPC / ydoc 保存顺序；不引入新 UI 库；只用现有设计 token 和共享组件（Button、showConfirm 等）；不在编辑器/画布祖先加 transform/contain；不改 tasks 表结构/RLS/migration，虚拟发生不写库；保持现有 e2e 选择器（必要时同步改测试）。
- 开 PR 后不要再推只改文档/PROGRESS 的提交；PROGRESS.md / TASK.md / PROMPT.md 只留本地。
- 如果你的额度/用量快用完（约剩 3%）或撞 usage/rate limit，立刻写 docs/handoff/calendar-recurring-occurrences-2026-10-20/HANDOFF.md（已完成什么、分支/提交状态、剩余步骤、注意事项）再停止。
