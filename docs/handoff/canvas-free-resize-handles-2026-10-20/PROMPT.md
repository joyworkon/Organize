你是 Organize 仓库（/Users/k/Documents/ZCode/Organize）的执行 Agent。请完整执行 docs/handoff/canvas-free-resize-handles-2026-10-20/TASK.md 里的任务，一直做到 PR 合并为止，不要只做计划就停。

所用模型：请在完成报告里写明实际模型 id（本任务按普通交互派发，预期 gpt-6.1-sol）。

步骤：
1. 读 TASK.md；`git checkout master && git pull --ff-only`；若被未提交文件挡住，先 `git stash`，切换后再 `git stash pop`。确认 master 含 `b38bc18`（#485）。新建分支 `feat/canvas-free-resize-handles`。
2. 先读相关代码（`apps/web/components/canvas/canvas-free-item.tsx` 的 beginDrag/onDragMove/endDrag/detachEsc 与 `.canvas-free-resize`、`canvas-viewport.tsx` ~L470-500 的 `canvas-free-group` 组框与 onGroupLive、`canvas-workspace.tsx` 的组移动/live 状态、`lib/canvas/snap.ts` 的 snapFreeItem/MIN_FREE_ITEM_WIDTH、`lib/canvas/free-selection.ts` 的 groupBounds/snapGroupMove、`lib/canvas/free-align.ts`、`lib/canvas/commands.ts` 的 updateFreeItem、`app/globals.css` 里 `.canvas-free-resize` / `.canvas-board-resize` 样式、`use-canvas-touch.ts`、`canvas-free-multi.test.tsx`），把勘察结论写到 docs/handoff/canvas-free-resize-handles-2026-10-20/PROGRESS.md（PROGRESS.md 只留本地，不要提交）。
3. 实现 TASK.md 的目标行为（A 单个自由容器 6 手柄 + Shift/Alt/Esc + 尺寸标签；B 多选整组等比缩放；C 手柄视觉统一与触屏命中区），纯函数补单测，必要时补组件测。
4. 本地验证：在 apps/web 下跑 `npx tsc --noEmit`、`npm run lint`、`npx vitest run`，全过再提交。
5. 推分支、用 `gh pr create` 开 PR（描述先写用户能感受到的变化，再写技术细节和视觉变化）。之后**不要再推只改文档/PROGRESS 的提交**。
6. 用 `gh pr checks <PR号> --watch` 等 CI；五项全绿（verify / db-test / e2e-test / sw-e2e / collab-e2e）后 `gh pr merge <PR号> --squash --delete-branch`，切回 master 并 `git pull --ff-only`。CI 失败就修代码再推，直到全绿。
7. 最后在 PROGRESS.md 写完成报告：用户能感受到的变化、改动文件、测试数、PR 号、合并提交、所用模型、遗留问题。

硬性规则：
- 不 force push，不直推 master，CI 未全绿不合并。
- 不杀 3000/3200 端口的进程；不覆盖或重新 clone 仓库。
- 不改 blockId 规则 / document JSON 结构 / revision / 保存队列 / 角色 RPC / ydoc 保存顺序；不引入新 UI 库；只用现有设计 token 和共享组件（Button、showConfirm 等）；不在画布祖先加 transform/contain；保持现有 e2e 选择器（必要时同步改测试）。
- 开 PR 后不要再推只改文档/PROGRESS 的提交；PROGRESS.md / TASK.md / PROMPT.md 只留本地。
- 如果你的额度/用量快用完（约剩 3%）或撞 usage/rate limit，立刻写 docs/handoff/canvas-free-resize-handles-2026-10-20/HANDOFF.md（已完成什么、分支/提交状态、剩余步骤、注意事项）再停止。
