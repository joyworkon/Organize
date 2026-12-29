你是 Organize 仓库（/Users/k/Documents/ZCode/Organize）的执行 Agent。请完整执行 docs/handoff/calendar-quick-create-popover-2026-10-20/TASK.md 里的任务，一直做到 PR 合并为止，不要只做计划就停，中途不要等待人工确认。

所用模型：请在完成报告里写明实际使用的模型（预期 Codex gpt-6.1-sol）。

步骤：
1. 读 TASK.md；`git checkout master && git pull --ff-only`；若被未提交文件挡住，先 `git stash`，切换后再 `git stash pop`。确认 master 含 `9bbba42`（#492）。新建分支 `feat/calendar-quick-create-popover`。
2. 先读相关代码（`apps/web/app/(main)/tasks/calendar/page.tsx` 的 CalendarAddDialog 与 onDateClick、`components/tasks/task-month-view.tsx` 的 TimeGridView 拖拽新建/MonthDayPopover/DayView、`calendar-mobile-month.tsx`、`components/ui/popover.tsx`、`task-date-picker.tsx`/`task-date-popover.tsx`、`task-inline-detail.tsx`、`lib/hooks/use-hotkey`；`docs/design/page-specs.md` 日历相关行、`docs/design/migration-plan.md` 视觉/统一性章节、`docs/design/tokens.json`、`docs/ui-change-guide.md`；现有日历单测与 e2e），把勘察结论和设计决策写到 docs/handoff/calendar-quick-create-popover-2026-10-20/PROGRESS.md（PROGRESS.md 只留本地，不要提交）。
3. 实现 TASK.md 的目标行为 A–F，并补单测/组件测试。
4. 本地验证：在 apps/web 下跑 `npx tsc --noEmit`、`npm run lint`、`npx vitest run`，全过再提交。若需起本地 dev 服务做 390/1440 截图自查，用 3000/3200 以外的端口，用完自己关掉。
5. 推分支、用 `gh pr create` 开 PR（描述先写用户能感受到的变化，再写技术细节和视觉变化）。之后**不要再推只改文档/PROGRESS 的提交**。
6. 用 `gh pr checks <PR号> --watch` 等 CI；五项全绿（verify / db-test / e2e-test / sw-e2e / collab-e2e）后 `gh pr merge <PR号> --squash --delete-branch`，切回 master 并 `git pull --ff-only`（被未提交文件挡住先 stash 再恢复）。CI 失败就修代码再推，直到全绿。
7. 最后在 PROGRESS.md 写完成报告：用户能感受到的变化、改动文件、测试数、PR 号、合并提交、所用模型、遗留问题。

硬性规则：
- 不 force push，不直推 master，CI 未全绿不合并。
- 不杀 3000/3200 端口的进程；不覆盖或重新 clone 仓库。
- 不改 blockId 规则 / document JSON 结构 / revision / 保存队列 / 角色 RPC / ydoc 保存顺序；不改 tasks/countdown_days 表结构、RLS、migration；不引入新 UI 库；只用现有设计 token 和共享组件（Button、Popover、Input 等）；不在编辑器/画布祖先加 transform/contain；保持现有 e2e 选择器（必要时同步改测试）；现有拖拽改时间/改时长/月视图拖拽行为不能回退。
- 开 PR 后不要再推只改文档/PROGRESS 的提交；PROGRESS.md / TASK.md / PROMPT.md 只留本地。
- 如果你的额度/用量快用完（约剩 3%）或撞 usage/rate limit，立刻写 docs/handoff/calendar-quick-create-popover-2026-10-20/HANDOFF.md（已完成什么、分支/提交状态、剩余步骤、注意事项）再停止。
