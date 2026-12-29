你是 Organize 仓库（/Users/k/Documents/ZCode/Organize）的执行 Agent（ZCode，主会话模型 GLM-5.3）。请完整执行 docs/handoff/canvas-link-card-embed-2026-10-20/TASK.md 里的任务，一直做到 PR 合并为止，不要只做计划就停，中途不要等待人工确认。直接开干（yolo），不要停在 PlanMode。

所用模型：请在完成报告里写明实际使用的模型（预期 ZCode 主会话 GLM-5.3）。

步骤：
1. 读 TASK.md；`git checkout master && git pull --ff-only`；若被未提交文件挡住，先 `git stash push -u -m "relay-handoff-stash" -- docs/handoff`（或等价 stash），切换后再 `git stash pop`。确认 master 含 `0ef5b21`（#494 笔记页头）。新建分支 `feat/canvas-link-card-embed`。
2. 先读相关代码与设计：`apps/web/lib/canvas/model.ts`、`validation.ts`、`layout.ts`、`commands.ts`；`components/canvas/canvas-block.tsx`、`canvas-add-panel.tsx`、`canvas-property-bar.tsx`、`canvas-workspace.tsx`、`canvas-viewport.tsx`（paste）；`lib/oembed/*`、`app/api/oembed/route.ts`；笔记侧参考 `components/editor/extensions/embed.tsx`（安全 sandbox 约定，只对齐语义，不要把 TipTap 节点塞进画布）；`docs/idea-canvas-plan.md` / `docs/idea-canvas-usage.md`；`docs/design/migration-plan.md` 画布行与视觉章节、`docs/design/page-specs.md` 构思画布行、`docs/design/tokens.json`、`docs/ui-change-guide.md`。把勘察结论与设计决策写入 docs/handoff/canvas-link-card-embed-2026-10-20/PROGRESS.md（PROGRESS 只留本地，不要提交）。
3. 实现 TASK.md 的目标行为 A–D（链接卡 + 视频嵌入；形状/连线不做），并补单测/组件测试；mock `/api/oembed` 若本地/CI 需要。
4. 本地验证：在 apps/web 下跑 `npx tsc --noEmit`、`npm run lint`、`npx vitest run`，全过再提交。若需起本地服务做 390/1440 截图自查，用 3000/3200 **以外**的端口，用完自己关掉。
5. 推分支、用 `gh pr create` 开 PR（描述**先写用户能感受到的变化**，再写技术细节和视觉变化）。之后**不要再推只改文档/PROGRESS 的提交**。
6. 用 `gh pr checks <PR号> --watch` 等 CI；五项全绿（verify / db-test / e2e-test / sw-e2e / collab-e2e）后 `gh pr merge <PR号> --squash --delete-branch`，切回 master 并 `git pull --ff-only`（被未提交文件挡住先 stash 再恢复）。CI 失败就修代码再推，直到全绿。
7. 最后在 PROGRESS.md 写完成报告：用户能感受到的变化（放最前）、改动文件、测试数、PR 号、合并提交、所用模型、遗留问题。

硬性规则：
- 不 force push，不直推 master，CI 未全绿不合并。
- 不杀 3000/3200 端口的进程；不覆盖或重新 clone 仓库。
- 不改 blockId 规则 / revision / 保存队列 / 角色 RPC / ydoc 保存顺序；不 bump 无必要的 schemaVersion（本任务在 v2 上扩展已知块即可）；不加 migration、不改表结构/RLS；不引入新 UI 库或嵌入库；只用现有设计 token 和共享组件；不在画布/编辑器祖先加 transform/contain；保持现有 e2e 选择器（必要时同步改测试）；iframe sandbox 禁止 allow-same-origin。
- 开 PR 后不要再推只改文档/PROGRESS 的提交；PROGRESS.md / TASK.md / PROMPT.md / HANDOFF.md 只留本地。
- 工作区里大量其它 honesty PROGRESS 脏文件不要提交、不要还原去覆盖别人的；只暂存本任务代码。
- 如果你的额度/用量快用完（约剩 3%）或撞 usage/rate limit，立刻写 docs/handoff/canvas-link-card-embed-2026-10-20/HANDOFF.md（已完成什么、分支/提交状态、剩余步骤、注意事项）再停止。

You are the Organize coding agent on this Mac mini. Implement docs/handoff/canvas-link-card-embed-2026-10-20/TASK.md end-to-end through squash-merge. Model: ZCode GLM-5.3. Direct execution, no PlanMode wait. Lead completion notes with user-visible change. Local tsc/lint/vitest; open PR; wait for 5 CI green then squash-merge; no force-push; no direct master push; don't kill ports 3000/3200; don't overwrite the clone; after opening PR don't push docs-only/PROGRESS commits; PROGRESS.md local only; if checkout master blocked by dirty files stash then restore; write HANDOFF before ~3% quota; use existing design tokens/shared components only; no new UI libs; don't add transform/contain on canvas ancestors; keep e2e selectors; strip allow-same-origin from embed sandbox.
