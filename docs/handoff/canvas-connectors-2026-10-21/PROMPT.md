你在仓库 /Users/k/Documents/ZCode/Organize（GitHub joyworkon/Organize）。请阅读并完成 docs/handoff/canvas-connectors-2026-10-21/TASK.md 中的任务。

流程要求：
1. git checkout master && git pull --ff-only，然后从最新 master 建分支 feat/canvas-connectors。
2. 先调研 apps/web/lib/canvas/*（model.ts、history.ts、clipboard.ts、validation.ts、snap.ts、free-*.ts）与 apps/web/components/canvas/*，确认连接线功能尚不存在，再实现。
3. 验证：pnpm 运行 tsc 类型检查、lint、完整 vitest；运行相关 Playwright e2e（新增 canvas-connectors.spec.ts 及受影响的 canvas 规格），在 390 与 1440 宽度下均通过。
4. 提交、推送分支、开 PR（描述写清用户可见变化）。等待全部五个 CI 检查（verify、db-test、e2e-test、sw-e2e、collab-e2e）完全变绿后再 squash-merge。失败则修复后再推。
5. 禁止 force push，禁止直接推 master。不要杀掉占用 3000 或 3200 端口的进程。
6. 本地维护 docs/handoff/canvas-connectors-2026-10-21/PROGRESS.md 记录进度；TASK.md、PROMPT.md、PROGRESS.md 永远不要提交。若额度接近约 3%，立刻写交接说明到 PROGRESS.md 后停止。
7. 合并后：git checkout master && git pull --ff-only，删除本地（及远端，如未自动删除）分支 feat/canvas-connectors。
8. 最终用中文汇报：先列用户可见的变化，再说技术细节、PR 号、CI 结果，并说明所用模型。
