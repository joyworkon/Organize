你是 Codex（ChatGPT App 自带 CLI）。Organize 仓库：/Users/k/Documents/ZCode/Organize。

任务：完整阅读并实现 docs/handoff/notes-file-attachment-toolbar-2026-10-22/TASK.md（笔记附件块选中工具栏 + 斜杠插入附件）。

先读 AGENTS.md、DESIGN.md、docs/ui-change-guide.md、docs/design/page-specs.md（笔记编辑），以及 TASK.md 列出的文件；对照 image-toolbar / code-block-toolbar / use-editor-upload 的既有模式实现，不要另起炉灶。

## 基线
- 最新 master：`6a43561dec4d645b4c34b489e97a3edac58f7644`（PR #517 已合）。
- 分支名：`feat/notes-file-attachment-toolbar`。
- 模型：**gpt-6.1-sol**（普通难度：NodeView 工具栏 + 斜杠接线；不碰协作/ydoc）。若判断更复杂或反复翻车，写 HANDOFF 说明并建议升 astra。

## 流程与规则
1. 从最新 master 切分支（`git fetch origin master && git checkout -B feat/notes-file-attachment-toolbar origin/master` 或等价；若未提交文件挡住切换，先 `git stash -u`，切好后 `git stash pop`；不要丢 docs/handoff）。
2. 在同目录 PROGRESS.md 记录进度与设计决策（**只留本地，不提交 PROGRESS.md 或任何 handoff 文件**）。只在 PR 真正合并后才勾「已合并」。
3. 实现 TASK.md 全部目标行为；补工具栏/纯函数单测 + 斜杠命令测 + 至少 1 条 e2e；勿破坏 note-attachments-panel / media-blocks 既有测试。
4. 本地验证：`npx tsc --noEmit`、`npx next lint --dir lib --dir components --dir app --max-warnings 0`、`npx vitest run`；相关 e2e 尽量过。
5. 只提交本任务源码/测试，开 PR（中文标题/描述，**先写用户能感受到的变化**）。
6. 用 `gh pr checks --watch` 等 CI 五项全绿（verify、db-test、e2e-test、sw-e2e、collab-e2e）后 **squash-merge**，删远程分支，切回 master 并 pull（被本地改动挡住先 stash 再恢复）。CI 红就修再推。
7. 禁止：force push、直推 master、杀 3000/3200 端口进程、覆盖或重新 clone 仓库、开 PR 后再推只改文档/PROGRESS 的提交。
8. 额度快到约 3% 或 usage/rate limit：先写同目录 HANDOFF.md + RESUME-PROMPT.md（完成/未完成/下一步/分支提交）再停。
9. 结束总结：用户可感变化（先一两句人话）、改动、PR、合并提交、验证、遗留、所用模型（gpt-6.1-sol）。

## 硬约束
- 界面只用现有设计 token 和共享组件；零新依赖（不要 PDF.js / 预览库）。
- 不改 blockId、document JSON 字段名、revision、保存队列、角色 RPC、ydoc 保存顺序。
- 不在编辑器/画布祖先加 `transform`/`contain`。
- 保持现有 e2e 选择器（`[data-file-attachment]` 等）；新工具栏 aria-label="附件工具栏"。
