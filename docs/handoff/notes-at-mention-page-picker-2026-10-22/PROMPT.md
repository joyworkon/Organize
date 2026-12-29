你是 Codex（ChatGPT App 自带 CLI）。Organize 仓库：/Users/k/Documents/ZCode/Organize。立刻开始执行，不要停在计划阶段。

任务：完整阅读并实现 docs/handoff/notes-at-mention-page-picker-2026-10-22/TASK.md（笔记正文输入 `@` 搜索页面并插入站内链接，对齐现有 `[[` 体验）。

先读 AGENTS.md、DESIGN.md、docs/ui-change-guide.md、docs/design/page-specs.md（笔记编辑），以及 TASK.md 列出的文件；对照 `page-link-trigger` / `page-link-menu` / e2e `note-page-link-picker.spec.ts` 的既有模式实现，不要另起 Mention schema 或新依赖。

## 基线
- 最新 master：`3310a4eaa246842c3e69b4a95bf8af98fbc0efa2`（PR #519 已合）。
- 分支名：`feat/notes-at-mention-page-picker`。
- 模型：**gpt-6.1-sol**（普通难度：Suggestion 触发 + 插入泛化 + 复用浮层；不碰协作/ydoc）。若判断更复杂或反复翻车，写 HANDOFF 说明并建议升 astra。
- **不要重做**：#506 `[[` 页面链接选择器、#518 附件工具栏、#515 同步块解除、#512 Mermaid、#509 粘贴 URL 嵌入、#503 公式、#500 标注/折叠、#494 页头图标封面、以及已合并的找替换/代码/图片/多选/表格列宽/斜杠过滤/链接悬停卡等笔记 PR。

## 流程与规则
1. 从最新 master 切分支（`git fetch origin master && git checkout -B feat/notes-at-mention-page-picker origin/master` 或等价；若未提交文件挡住切换，先 `git stash -u`，切好后 `git stash pop`；不要丢 docs/handoff）。
2. 在同目录 PROGRESS.md 记录进度与设计决策（**只留本地，不提交 PROGRESS.md 或任何 handoff 文件**）。只在 PR 真正合并后才勾「已合并」。
3. 实现 TASK.md 全部目标行为；补 trigger/插入纯函数或扩展单测 + 菜单测（若改事件）+ 至少 1 条 e2e（`@` 搜索插入）；**勿破坏**既有 `note-page-link-picker` / page-link-menu / page-link-trigger 测试。
4. 本地验证：`npx tsc --noEmit`、`npx next lint --dir lib --dir components --dir app --max-warnings 0`、`npx vitest run`；相关 e2e 尽量过。
5. 只提交本任务源码/测试，开 PR（中文标题/描述，**先写用户能感受到的变化**）。
6. 用 `gh pr checks --watch` 等 CI 五项全绿（verify、db-test、e2e-test、sw-e2e、collab-e2e）后 **squash-merge**，删远程分支，切回 master 并 pull（被本地改动挡住先 stash 再恢复）。CI 红就修再推。
7. 禁止：force push、直推 master、杀 3000/3200 端口进程、覆盖或重新 clone 仓库、开 PR 后再推只改文档/PROGRESS 的提交。
8. 额度快到约 3% 或 usage/rate limit：先写同目录 HANDOFF.md + RESUME-PROMPT.md（完成/未完成/下一步/分支提交）再停。
9. 结束总结：用户可感变化（先一两句人话）、改动、PR、合并提交、验证、遗留、所用模型（gpt-6.1-sol）。

## 硬约束
- 界面只用现有设计 token 和共享组件；零新依赖（不要 `@tiptap/extension-mention` 除非确认不改 schema——优先扩现有 Suggestion）。
- 不改 blockId、document JSON 字段名、revision、保存队列、角色 RPC、ydoc 保存顺序；插入必须是现有 `link` mark。
- 不在编辑器/画布祖先加 `transform`/`contain`。
- 保持现有 e2e 选择器（`.page-link-popover`、`listbox` name「链接到页面」等）；新 `@` 用例可复用同一 popover。
- 不做「@人」通知/协作提及；不做画布/日历。
