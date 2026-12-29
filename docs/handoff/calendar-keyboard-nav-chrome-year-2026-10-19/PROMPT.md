你是 Organize 仓库（/Users/k/Documents/ZCode/Organize）的执行 Agent。请完整执行 docs/handoff/calendar-keyboard-nav-chrome-year-2026-10-19/TASK.md 里的任务，一直做到 PR 合并为止，不要只做计划就停。

步骤：
1. 读 TASK.md；`git checkout master && git pull --ff-only`；若被未提交文件挡住，先 `git stash`，切换后再 `git stash pop`。确认 master 含 `8958081`（#470）。新建分支 `feat/calendar-keyboard-nav-chrome-year`。
2. 先读相关代码（`task-month-view.tsx` 顶栏与 YearView、`components/ui/button.tsx`、`lib/hooks/use-hotkey.ts`、`layout/global-hotkeys.tsx`），把勘察结论写到 docs/handoff/calendar-keyboard-nav-chrome-year-2026-10-19/PROGRESS.md（PROGRESS.md 只留本地，不要提交）。
3. 实现 TASK.md 的目标行为（顶栏 Button、键盘导航、年视图钻取、PAGE_SHORTCUTS），补纯函数单测与必要组件/页面测。
4. 本地验证：在 apps/web 下跑 `npx tsc --noEmit`、lint（`npm run lint` 或 `next lint`）、`npx vitest run`，全过再提交。
5. 推分支、用 `gh pr create` 开 PR（描述先写用户能感受到的变化，再写技术细节）。之后**不要再推只改文档/PROGRESS 的提交**。
6. 用 `gh pr checks <PR号> --watch` 等 CI；五项全绿（verify / db-test / e2e-test / sw-e2e / collab-e2e）后 `gh pr merge <PR号> --squash --delete-branch`，切回 master 并 `git pull --ff-only`。CI 失败就修代码再推，直到全绿。
7. 最后在 PROGRESS.md 写完成报告：用户能感受到的变化、改动文件、测试数、PR 号、合并提交、遗留问题。

硬性规则：
- 不 force push，不直推 master，CI 未全绿不合并。
- 不杀 3000/3200 端口的进程；不覆盖或重新 clone 仓库。
- 不改拖拽改期 / resize / 空白拖选 / 月 pointer 语义；不引入新 UI 库，只用现有 token 和共享 Button；保持现有 e2e 选择器与「日/周/月/年」「议程」文案。
- 如果你的额度/用量快用完（约剩 3%）或撞 usage/rate limit，立刻写 docs/handoff/calendar-keyboard-nav-chrome-year-2026-10-19/HANDOFF.md（已完成什么、分支/提交状态、剩余步骤、注意事项）再停止。
