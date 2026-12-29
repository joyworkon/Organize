你是 Organize 仓库（/Users/k/Documents/ZCode/Organize）的执行 Agent。请完整执行 docs/handoff/notes-code-block-toolbar-2026-10-20/TASK.md 里的任务，一直做到 PR 合并为止，不要只做计划就停。立刻开始执行，不要先问确认。

所用模型：本任务由 **ZCode GLM-5.3** 执行（Codex 撞 usage limit 至约 10:01 PDT）；请在完成报告里写明实际模型 id。立刻执行，不要只做计划。

步骤：
1. 读 TASK.md；`git checkout master && git pull --ff-only`；若被未提交文件挡住，先 `git stash`，切换后再 `git stash pop`。确认 master 含 `bc814bc`（#484）。新建分支 `feat/notes-code-block-toolbar`。
2. 先读相关代码（`editor-extensions.ts` 的 StarterKit/codeBlock、`globals.css` 的 `.organize-editor pre`、`image-toolbar.tsx` / `resizable-image.tsx`、`mermaid-node.tsx` / `html-embed.tsx` 工具条模式、`block-commands.ts` 代码块插入、`lib/export/tiptap-to-md.ts` 的 language、`block-utils.ts` 的 BLOCK_ID_TYPES、bubble 在 codeBlock 上的行为），把勘察结论写到 docs/handoff/notes-code-block-toolbar-2026-10-20/PROGRESS.md（PROGRESS.md 只留本地，不要提交）。
3. 实现 TASK.md 的目标行为 A–F（NodeView 工具栏、语言、复制、换行、斜杠回归、测试）。**不要**安装 lowlight/highlight.js/shiki/prism。纯函数优先抽到独立模块并补单测。
4. 本地验证：在 apps/web 下跑 `npx tsc --noEmit`、`npm run lint`、`npx vitest run`，全过再提交。
5. 推分支、用 `gh pr create` 开 PR（描述**先写用户能感受到的变化**，再写技术细节）。之后**不要再推只改文档/PROGRESS 的提交**。
6. 用 `gh pr checks <PR号> --watch` 等 CI；五项全绿（verify / db-test / e2e-test / sw-e2e / collab-e2e）后 `gh pr merge <PR号> --squash --delete-branch`，切回 master 并 `git pull --ff-only`（被未提交文件挡住时先 stash 再恢复）。CI 失败就修代码再推，直到全绿。
7. 最后在 PROGRESS.md 写完成报告：用户能感受到的变化（放最前）、改动文件、测试数、PR 号、合并提交、所用模型、遗留问题。

硬性规则：
- 不 force push，不直推 master，CI 未全绿不合并。
- 不杀 3000/3200 端口的进程；不覆盖或重新 clone 仓库。
- 不改 blockId 规则 / document JSON 结构（只允许可选 `wrap` 默认关 + 使用已有 `language`）/ revision / 保存队列 / 角色 RPC / ydoc 保存顺序；不引入新 UI 库或语法高亮库；只用现有设计 token 和共享组件；不在编辑器/画布祖先加 transform/contain；保持现有 e2e 选择器（必要时同步改测试）。
- 开 PR 后不要再推只改文档/PROGRESS 的提交；PROGRESS.md / TASK.md / PROMPT.md 只留本地。
- 如果你的额度/用量快用完（约剩 3%）或撞 usage/rate limit，立刻写 docs/handoff/notes-code-block-toolbar-2026-10-20/HANDOFF.md（已完成什么、分支/提交状态、剩余步骤、注意事项）再停止。
