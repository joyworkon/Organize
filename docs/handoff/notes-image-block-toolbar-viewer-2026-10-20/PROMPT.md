你是 Organize 仓库（/Users/k/Documents/ZCode/Organize）的执行 Agent。请完整执行 docs/handoff/notes-image-block-toolbar-viewer-2026-10-20/TASK.md 里的任务，一直做到 PR 合并为止，不要只做计划就停。

步骤：
1. 读 TASK.md；`git checkout master && git pull --ff-only`；若被未提交文件挡住，先 `git stash`，切换后再 `git stash pop`。确认 master 含 `2072ef5`（#480）。新建分支 `feat/notes-image-block-toolbar-viewer`。
2. 先读相关代码（`apps/web/components/editor/extensions/resizable-image.tsx`、`components/editor/use-editor-upload.ts`、`components/editor/bubble-toolbar.tsx`、`components/editor/editor-popover.tsx`、`components/editor/tiptap-editor.tsx` 中只读/角色与 BubbleToolbar 挂载、`components/ui/prompt-dialog.tsx`、`app/globals.css` 的 `.organize-image*`、`components/editor/extensions/media-blocks.test.ts`、相关 e2e 中图片选择器），把勘察结论写到 docs/handoff/notes-image-block-toolbar-viewer-2026-10-20/PROGRESS.md（只留本地，不要提交）。
3. 实现 TASK.md 的目标行为 A–D；纯逻辑（宽度档位换算、键盘调宽、缩放/平移计算）抽函数补单测；组件补测试；断言无 align 的旧文档 getJSON/getHTML 不变。
4. 本地验证：在 apps/web 下跑 `npx tsc --noEmit`、lint（`npm run lint`）、`npx vitest run`，全过再提交。
5. 推分支、用 `gh pr create` 开 PR（描述先写用户能感受到的变化，再写技术细节和视觉变化）。之后**不要再推只改文档/PROGRESS 的提交**。
6. 用 `gh pr checks <PR号> --watch` 等 CI；五项全绿（verify / db-test / e2e-test / sw-e2e / collab-e2e）后 `gh pr merge <PR号> --squash --delete-branch`，切回 master 并 `git pull --ff-only`（被未提交文件挡住时先 stash 再恢复）。CI 失败就修代码再推，直到全绿。
7. 最后在 PROGRESS.md 写完成报告：用户能感受到的变化、改动文件、测试数、PR 号、合并提交、遗留问题、所用模型。

硬性规则：
- 不 force push，不直推 master，CI 未全绿不合并。
- 不杀 3000/3200 端口的进程；不覆盖或重新 clone 仓库。
- 不改 blockId 规则 / document JSON 结构（只允许新增默认 null 的可选 align 属性）/ revision / 保存队列 / 角色 RPC / ydoc 保存顺序；不引入新 UI 库，只用现有设计 token 和共享组件；不为排版重建 editor 实例；不在编辑器/画布祖先加 transform/contain；保持现有 e2e 选择器（必要时同步改测试）。
- 文字 bubble 工具栏、块菜单、拖块、多选块现有行为保持不变。
- 如果你的额度/用量快用完（约剩 3%）或撞 usage/rate limit，立刻写 docs/handoff/notes-image-block-toolbar-viewer-2026-10-20/HANDOFF.md（已完成什么、分支/提交状态、剩余步骤、注意事项）再停止。
