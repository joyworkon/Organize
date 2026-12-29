你是 Organize 仓库（/Users/k/Documents/ZCode/Organize）的执行 Agent。请完整执行 docs/handoff/canvas-touch-pan-pinch-minimap-2026-10-20/TASK.md 里的任务，一直做到 PR 合并为止，不要只做计划就停。

步骤：
1. 读 TASK.md；`git checkout master && git pull --ff-only`；若被未提交文件挡住，先 `git stash`，切换后再 `git stash pop`。确认 master 含 `2c56061`（#475）。新建分支 `feat/canvas-touch-pan-pinch-minimap`。
2. 先读相关代码（`apps/web/components/canvas/canvas-viewport.tsx` 的 wheel/gesture/zoomAt/beginPan/onPanMove/endPan/zoomToFit、`use-canvas-pointer.ts` 的 down/move/finish/clickCapture、`canvas-workspace.tsx` 的缩放组（约 1340 行）、narrow/readOnly/previewMode、fitAll、`use-canvas-scene.ts` 的 scene 几何、`lib/canvas/coords.ts`、`app/globals.css` 的 `.canvas-viewport`/`.canvas-zoom`、现有 canvas 单测与 e2e），把勘察结论写到 docs/handoff/canvas-touch-pan-pinch-minimap-2026-10-20/PROGRESS.md（PROGRESS.md 只留本地，不要提交）。
3. 实现 TASK.md 的目标行为（A 触屏单指平移 + 双指捏合缩放；B 可开关的小地图，点击/拖动跳转），几何与手势抽纯函数并补单测，补必要组件测。
4. 本地验证：在 apps/web 下跑 `npx tsc --noEmit`、lint（`npm run lint`）、`npx vitest run`，全过再提交。
5. 推分支、用 `gh pr create` 开 PR（描述先写用户能感受到的变化，再写技术细节和视觉变化）。之后**不要再推只改文档/PROGRESS 的提交**。
6. 用 `gh pr checks <PR号> --watch` 等 CI；五项全绿（verify / db-test / e2e-test / sw-e2e / collab-e2e）后 `gh pr merge <PR号> --squash --delete-branch`，切回 master 并 `git pull --ff-only`。CI 失败就修代码再推，直到全绿。
7. 最后在 PROGRESS.md 写完成报告：用户能感受到的变化、改动文件、测试数、PR 号、合并提交、遗留问题。

硬性规则：
- 不 force push，不直推 master，CI 未全绿不合并。
- 不杀 3000/3200 端口的进程；不覆盖或重新 clone 仓库。
- 不改 blockId 规则 / document JSON 结构 / revision / 保存队列 / 角色 RPC / ydoc 保存顺序；不引入新 UI 库或手势库，只用现有设计 token 和共享组件（Button 等）；不在画布或编辑器祖先加 transform/contain（小地图放在视口外的覆盖层）；保持现有 e2e 选择器（必要时同步改测试）。
- 鼠标/触控板现有行为（空格拖、中键拖、wheel 平移、⌘/ctrl+wheel 缩放、Safari gesture、双击空白建版面）必须保持不变；文本编辑态里的触摸/选择保持原生行为。
- 如果你的额度/用量快用完（约剩 3%）或撞 usage/rate limit，立刻写 docs/handoff/canvas-touch-pan-pinch-minimap-2026-10-20/HANDOFF.md（已完成什么、分支/提交状态、剩余步骤、注意事项）再停止。
