你是 ZCode（GLM-5.3）。Organize 仓库路径：/Users/k/Documents/ZCode/Organize。使用 yolo 模式直接执行，不要停在计划阶段。

任务：完整阅读并实现 docs/handoff/notes-mermaid-live-preview-2026-10-22/TASK.md（笔记 Mermaid 实时预览编辑浮层 + 选中工具栏，对齐公式 #503 体验）。先读 AGENTS.md、DESIGN.md、docs/ui-change-guide.md 相关段，以及 `mermaid-node.tsx`、`math-editor-dialog.tsx`、`math-toolbar.tsx` 再动手。

## 基线
- 最新 master：`f35f7d6725622af264ff8985821bb0e9481f1ba8`（PR #511 已合）。
- 分支名：`feat/notes-mermaid-live-preview`。
- **不要重做** #503（公式）、#506（[[ 链接）、#509（粘贴 URL 嵌入）、#511（日历拖选）。

## 流程与规则
1. 从最新 master 切分支。若 checkout/pull 被未提交文件挡住：`git stash -u` → 操作 → `git stash pop` 恢复；不要丢 docs/handoff。
2. 在本目录 PROGRESS.md 记进度（**只留本地，不要提交 PROGRESS 或其他 handoff 文件**）。
3. 本地：tsc、lint（零警告）、vitest 全过；相关 e2e 尽量过。
4. 只提交本任务源码/测试，开 PR（中文标题/描述，先写用户能感受到的变化）。
5. 用 gh 等 CI 五项全绿（verify、db-test、e2e-test、sw-e2e、collab-e2e）后 **squash-merge**，删分支，切回 master 并 pull。CI 红就修再推。
6. 禁止：force push、直推 master、杀 3000/3200、覆盖或重新 clone、开 PR 后再推只改文档/PROGRESS 的提交。
7. 额度快到约 3% 或无法继续时：先写/更新 HANDOFF.md（完成/未完成/下一步/分支提交）再停。
8. 结束总结：用户可感变化（先一两句人话）、改动、PR、合并提交、验证、遗留、模型（ZCode GLM-5.3）。
