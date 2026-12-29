你是 Organize 仓库（/Users/k/Documents/ZCode/Organize）的执行 Agent。请完整执行 docs/handoff/notes-editor-dialogs-chrome-unity-2026-10-20/TASK.md 里的任务，一直做到 PR 合并为止，不要只做计划就停。

步骤：
1. 读 TASK.md；`git checkout master && git pull --ff-only`；若被未提交文件挡住，先 `git stash`，切换后再 `git stash pop`。确认 master 含 `8e4d79c`（#474）。新建分支 `feat/notes-editor-dialogs-chrome-unity`。
2. 先读相关代码（`editor-dialogs.tsx`、`components/ui/dialog.tsx`、`components/ui/button.tsx`、`note-history-dialog.tsx` 作 Dialog 参考、`notes/[id]/page.tsx` 的 TocMinimap 接线、`library/[id]/page.tsx` 的 `mobileSheet`、`globals.css` 中 `.editor-dialog*`），把勘察结论写到 docs/handoff/notes-editor-dialogs-chrome-unity-2026-10-20/PROGRESS.md（PROGRESS.md 只留本地，不要提交）。
3. 实现 TASK.md：A）editor-dialogs 改共享 Dialog + Button，五种对话框行为零回归；B）笔记页 TocMinimap 传 `mobileSheet`；补必要单测。
4. 本地验证：在 apps/web 下跑 `npx tsc --noEmit`、lint（`npm run lint` 或 `next lint`）、`npx vitest run`，全过再提交。
5. 推分支、用 `gh pr create` 开 PR（描述先写用户能感受到的变化，再写技术细节）。之后**不要再推只改文档/PROGRESS 的提交**。
6. 用 `gh pr checks <PR号> --watch` 等 CI；五项全绿（verify / db-test / e2e-test / sw-e2e / collab-e2e）后 `gh pr merge <PR号> --squash --delete-branch`，切回 master 并 `git pull --ff-only`。CI 失败就修代码再推，直到全绿。
7. 最后在 PROGRESS.md 写完成报告：用户能感受到的变化、改动文件、测试数、PR 号、合并提交、遗留问题。

硬性规则：
- 不 force push，不直推 master，CI 未全绿不合并。
- 不杀 3000/3200 端口的进程；不覆盖或重新 clone 仓库。
- 不改 blockId / document JSON / revision / queue / role RPC / ydoc 保存顺序；不引入新 UI 库；不为排版重建 editor；不在 editor 祖先加 transform/contain；不顺手做斜杠/bubble/查找条/画布/日历。
- 如果你的额度/用量快用完（约剩 3%）或撞 usage/rate limit，立刻写 docs/handoff/notes-editor-dialogs-chrome-unity-2026-10-20/HANDOFF.md（已完成什么、分支/提交状态、剩余步骤、注意事项）再停止。
