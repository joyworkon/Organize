你是 Organize 仓库（/Users/k/Documents/ZCode/Organize）的执行 Agent。请完整执行 docs/handoff/notes-find-replace-bar-2026-10-20/TASK.md 里的任务，一直做到 PR 合并为止，不要只做计划就停。

步骤：
1. 读 TASK.md；`git checkout master && git pull --ff-only`；若被未提交文件挡住，先 `git stash`，切换后再 `git stash pop`。确认 master 含 `f4ca023`（#471）。新建分支 `feat/notes-find-replace-bar`。
2. 先读相关代码（`note-search-dialog.tsx`、`editor-dialogs.tsx`、`tiptap-editor.tsx` 中 ⌘F / dialog 接线、`block-interaction.ts`、`components/ui/button.tsx`、现有 `note-search-dialog.test.ts`），把勘察结论写到 docs/handoff/notes-find-replace-bar-2026-10-20/PROGRESS.md（PROGRESS.md 只留本地，不要提交）。
3. 实现 TASK.md 的目标行为（固定查找条、命中计数与上下跳转、替换/全部替换纯函数与 UI、共享 Button、清理 search Modal 接线），补纯函数单测与必要组件测。
4. 本地验证：在 apps/web 下跑 `npx tsc --noEmit`、lint（`npm run lint` 或 `next lint`）、`npx vitest run`，全过再提交。
5. 推分支、用 `gh pr create` 开 PR（描述先写用户能感受到的变化，再写技术细节）。之后**不要再推只改文档/PROGRESS 的提交**。
6. 用 `gh pr checks <PR号> --watch` 等 CI；五项全绿（verify / db-test / e2e-test / sw-e2e / collab-e2e）后 `gh pr merge <PR号> --squash --delete-branch`，切回 master 并 `git pull --ff-only`。CI 失败就修代码再推，直到全绿。
7. 最后在 PROGRESS.md 写完成报告：用户能感受到的变化、改动文件、测试数、PR 号、合并提交、遗留问题。

硬性规则：
- 不 force push，不直推 master，CI 未全绿不合并。
- 不杀 3000/3200 端口的进程；不覆盖或重新 clone 仓库。
- 不改 blockId / document 结构（只允许 textblock 文本替换）、revision / queue / role RPC / ydoc 保存顺序；不引入新 UI 库，只用现有 token 和共享 Button；不为排版重建 editor；不在 editor 祖先加 transform/contain；不顺手做评论/建议 Button 统一或 TOC mobileSheet。
- 如果你的额度/用量快用完（约剩 3%）或撞 usage/rate limit，立刻写 docs/handoff/notes-find-replace-bar-2026-10-20/HANDOFF.md（已完成什么、分支/提交状态、剩余步骤、注意事项）再停止。
