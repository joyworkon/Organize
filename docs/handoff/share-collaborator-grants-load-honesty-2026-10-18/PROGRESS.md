# PROGRESS

- 2026-10-18 约 18:16 Asia/Taipei：规划方（五狗）写好 TASK.md / PROMPT.md，派给 ZCode（GLM-5.3）。基线 master `b08dea5`（#405 lesson-detail-link-options-load-honesty 已合并）。下一任务：分享对话框 CollaboratorGrants 授权列表加载失败诚实处理。
- 2026-10-18 ZCode 开工。步骤 1：`git checkout master && git pull origin master` → Already up to date，HEAD `b08dea5`；`git checkout -b fix/share-collaborator-grants-load-honesty`。工作树里其它任务目录的 PROGRESS.md 改动与未跟踪 `docs/handoff/*` 保持不动，提交时只 add 本任务文件。
- 步骤 2 核对（`apps/web/components/share/resource-share-dialog.tsx` @ `b08dea5`）：
  1. ✅ 属实。CollaboratorGrants 579–644 行：`resource_acl` 查询 `error` 会 `throw`（599 行），落入 `catch { if (active) setRows([]); }`（613–614 行）→ `rows.length === 0` → 渲染「这篇内容通过协作空间与你共享。」（631–632 行）。失败与真空态不可区分，确为假空态。
  2. ✅ 属实。`workspaces` 名称查询（603 行）只解构 `data`、丢 `error`，`wsRows || []` 回退显示名「协作空间」。本任务不改。
  3. ✅ 属实。InviteSection（#402 `nextInviteWorkspacesAfterLoad`）、TransferOwnershipSection（#403 `nextTransferCandidatesAfterLoad` + `candidatesRef` + 可重入 `loadCandidates` + `role="alert"` 重试行）已诚实，本任务不碰。
  结论：问题未修，继续。实现方式与 #403 同构：纯函数 `lib/share/collaborator-grants-load.ts` + 组件内 `lastSuccessRef` / 可重入 `loadGrants` / 错误重试行。
- 步骤 3 实现：
  - 新增 `apps/web/lib/share/collaborator-grants-load.ts`：`CollaboratorGrantRow { wsName; role }`、`COLLABORATOR_GRANTS_LOAD_ERROR_MESSAGE = "协作授权加载失败"`、`nextCollaboratorGrantsAfterLoad({ previous, data, error }) → { rows, loadError }`（成功 → `data ? [...data] : []` 无错；失败 → `previous` 同引用 + 错误文案）。
  - 新增 `collaborator-grants-load.test.ts` 5 个用例：成功有数据（新数组、顺序保持）/ 成功 null 与空数组 → 真空态 / 失败有 previous → 同引用 + 文案 / 失败 previous 空 → 空数组 + 文案 / 失败 error 为布尔 true（组件 failed 标志）。
  - `resource-share-dialog.tsx` 仅改 CollaboratorGrants + 一处 import：`rows` 改用 `CollaboratorGrantRow[]`；新增 `reloading` / `loadError` state 与 `lastSuccessRef`；mount 加载抽成可重入 `loadGrants(signal?)`（useCallback，`signal.active` 过期丢弃），try 内组装 `assembled`、catch 置 `failed = true`，统一经纯函数落状态，成功才更新 ref 与 rows；渲染：`loading` 转圈 → `loadError && rows.length === 0` 只显示 `role="alert"` 错误行（`text-xs text-destructive`）+「重试」按钮（重试中禁用、文案「重试中…」）→ 真空（成功且无行）才显示「这篇内容通过协作空间与你共享。」→ 有行时列表 + 下方错误行（若 loadError 非空）。`workspaces` 名称查询丢 error 的降级原样保留。未动 InviteSection / WorkspaceGrantsSection / TransferOwnershipSection / 公开链接 / globals.css。
- 步骤 4 本地验证（仓库根目录）：
  - `corepack pnpm -C apps/web exec tsc --noEmit` → exit 0
  - `corepack pnpm -C apps/web lint` → ✔ No ESLint warnings or errors（exit 0）
  - `corepack pnpm -C apps/web exec vitest run` → exit 0，**2060 passed / 2 skipped**（273 文件，基线 2055，+5 符合 ≥4）；单跑新文件 5/5 通过。stderr 里 `Not implemented: window.focus` 为 jsdom 既有噪音（notifications-click.test.ts），非失败。未跑 e2e。
- 步骤 5：提交 `b0fbd55`（只含 4 个文件：resource-share-dialog.tsx / collaborator-grants-load.ts / .test.ts / 本目录 PROGRESS.md；其它 docs/handoff 改动未暂存）→ `git push -u origin fix/share-collaborator-grants-load-honesty` → `gh pr create` → **PR #406** https://github.com/joyworkon/Organize/pull/406。等 CI 五项。
- CI（run 39119916706）五项全绿：db-test 2m26s / verify 3m22s / sw-e2e 4m20s / e2e-test 7m36s / collab-e2e 9m58s。
- `gh pr merge 406 --squash --delete-branch` → 远端已合并（mergedAt 2026-10-18T10:47:38Z）；本地 `--delete-branch` 的切换步骤因本文件有未提交改动而中止（gh 的局部失败，不影响合并）。手动收尾：`git stash push -- <本文件>` → `git checkout master && git pull origin master`（HEAD **`7c807b5`** = #406 squash）→ `git branch -D fix/share-collaborator-grants-load-honesty` → 远端分支 gh 未删成，`git push origin --delete fix/share-collaborator-grants-load-honesty` 已删 → `git fetch --prune` → `git stash pop`。`git branch -a` 无残枝。
- **最终状态（2026-10-18 Asia/Taipei，ZCode）**：
  - PR **#406** 已 squash 合并进 master，合并提交 **`7c807b5`**；本地 master 已同步到该提交；本地与远端特性分支均已删除。
  - vitest **2060 passed / 2 skipped**（基线 2055，+5）；tsc / lint exit 0；CI 五项全绿。
  - 完成定义逐条：✅ CollaboratorGrants 加载失败不再伪装成「这篇内容通过协作空间与你共享」——无旧快照显示 `role="alert"` 错误行 +「重试」，有旧快照保留列表 + 下方错误行；真空态仅在成功且零行时显示。✅ 新增纯函数 `lib/share/collaborator-grants-load.ts` + 5 单测。✅ 未改 InviteSection / WorkspaceGrantsSection / TransferOwnershipSection / 公开链接 / transfer RPC / invite API / e2e / globals.css；`workspaces` 名称查询丢 error 的降级保留。
  - 本条及步骤 5 之后的记录仅保留在本地 PROGRESS.md（未提交），按 TASK.md 步骤 6 不再开文档 PR。
  - 遗留 follow-up（本任务范围外，供规划方参考）：`workspaces` 名称查询（`resource-share-dialog.tsx` CollaboratorGrants 内 `.from("workspaces").select("id, name")`）仍丢 `error` 并回退显示名「协作空间」，属「有授权行但名字缺失」，可单独立项。
  - 进程退出。
