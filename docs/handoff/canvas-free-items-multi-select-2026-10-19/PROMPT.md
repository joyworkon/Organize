你是 Organize 仓库（/Users/k/Documents/ZCode/Organize）的执行 Agent。请完整执行 docs/handoff/canvas-free-items-multi-select-2026-10-19/TASK.md 里的任务，一直做到 PR 合并为止，不要只做计划就停。

步骤：
1. 读 TASK.md；`git checkout master && git pull --ff-only`；若被未提交文件挡住，先 `git stash`，切换后再 `git stash pop`。新建分支 `feat/canvas-free-items-multi-select`。
2. 先读相关代码（canvas-store.ts、use-canvas-pointer.ts、canvas-free-item.tsx、canvas-viewport.tsx、canvas-shortcuts.ts、canvas-workspace.tsx、canvas-property-bar.tsx、lib/canvas/snap.ts、lib/canvas/commands.ts 及其测试），把勘察结论写到 docs/handoff/canvas-free-items-multi-select-2026-10-19/PROGRESS.md（PROGRESS.md 只留本地，不要提交）。
3. 实现 TASK.md 的目标行为，补单测/组件测试。
4. 本地验证：在 apps/web 下跑 `npx tsc --noEmit`、lint（`npm run lint` 或 `next lint`）、`npx vitest run`，全过再提交。
5. 推分支、用 `gh pr create` 开 PR（描述写清用户能感受到的变化 + 技术细节）。之后**不要再推只改文档/PROGRESS 的提交**。
6. 用 `gh pr checks <PR号> --watch` 等 CI；五项全绿后 `gh pr merge <PR号> --squash --delete-branch`，切回 master 并 `git pull --ff-only`。CI 失败就修代码再推，直到全绿。
7. 最后在 PROGRESS.md 写完成报告：用户能感受到的变化、改动文件、测试数、PR 号、合并提交、遗留问题。

硬性规则：
- 不 force push，不直推 master，CI 未全绿不合并。
- 不杀 3000/3200 端口的进程；不覆盖或重新 clone 仓库。
- 不改画布文档 JSON 结构 / blockId / revision / 保存队列 / CAS / 角色 RPC；不在画布祖先加 transform/contain；不引入新 UI 库，只用现有 token 和共享组件；保持现有 e2e 选择器。
- 如果你的额度/用量快用完（约剩 3%）或撞 usage/rate limit，立刻写 docs/handoff/canvas-free-items-multi-select-2026-10-19/HANDOFF.md（已完成什么、分支/提交状态、剩余步骤、注意事项）再停止。
