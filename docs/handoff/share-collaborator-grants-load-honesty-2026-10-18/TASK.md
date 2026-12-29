# 任务：分享对话框协作者视图「授权空间列表」加载失败被静默吞成「这篇内容通过协作空间与你共享」（规划：五狗；执行：ZCode）

**执行 Agent：ZCode（GLM-5.3）**。Codex 约到 2026-10-22 前不可用，故本任务派给 ZCode，不用 Codex / Kimi。

仓库 `/Users/k/Documents/ZCode/Organize`，基线 master `b08dea5`（#405 lesson-detail-link-options-load-honesty 已合并）。只做下面这件事，不要扩大范围。

## 背景
`docs/design/migration-plan.md` 测试矩阵「data & network」：失败可重试、不假装成功、状态配文字。#381–#405 已修完多处同类问题（含 #402 InviteSection 工作区列表、#403 TransferOwnershipSection 移交候选）。分享对话框**属主**侧已诚实，但**协作者**侧 `CollaboratorGrants` 仍把 ACL 加载失败伪装成「通过协作空间共享」的成功空态。

规划方核查（基线 `b08dea5`，`apps/web/components/share/resource-share-dialog.tsx`）：

1. **CollaboratorGrants 加载**（约 579–645 行）：`resource_acl` 查 `workspace_id, access_role`；`error` 会 `throw`，落入 `catch { if (active) setRows([]); }`（约 613–614 行）。失败 → `rows = []` → 渲染 **「这篇内容通过协作空间与你共享。」**（约 632–634 行）。用户会以为加载成功、只是没有可列的授权空间——在撒谎（真实失败与「真有共享但列表为空」不可区分）。
2. `workspaces` 名称查询（约 603–605 行）丢掉 `error`、用 `wsRows || []` 回退显示名「协作空间」——属「有授权行但名字缺失」，**本任务可不改**（仍可成功出 rows）；焦点是 catch 吞错把整表清空。
3. 属主侧 InviteSection / WorkspaceGrantsSection / TransferOwnershipSection / 公开链接已诚实，**本任务不要改**。

## 目标
1. **新增纯函数**：`apps/web/lib/share/collaborator-grants-load.ts` + `collaborator-grants-load.test.ts`（`lib/share/` 已存在）。
   - 类型：`CollaboratorGrantRow = { wsName: string; role: string }`（与组件内 rows 对齐）。
   - 常量 `COLLABORATOR_GRANTS_LOAD_ERROR_MESSAGE = "协作授权加载失败"`。
   - `nextCollaboratorGrantsAfterLoad({ previous, data, error })` → `{ rows: CollaboratorGrantRow[]; loadError: string | null }`：
     - 成功（`error` 为假值）→ `rows = data ? [...data] : []`，`loadError = null`。
     - 失败 → `rows = previous`（同引用；首次失败 previous 为空数组），`loadError` = 常量。
   - 单测至少 4 个：成功有数据、成功 data null/空 → 空数组无错、失败有 previous → 同引用 + 错误文案、失败 previous 空 → 空数组 + 错误文案。
2. **组件改动**（仅 `CollaboratorGrants` 内）：
   - 新增 `loadError` state；`lastSuccessRef`（或等价）存上次成功 `rows`。
   - 把 mount 加载抽成可重入 `loadGrants`（useCallback）：整段成功时把组装好的 rows 交给纯函数（`error: null`）并更新 ref；`catch` / 查询失败走纯函数失败分支（**不覆盖**已有 rows）。
   - 渲染：`loading` 仍转圈；若 `loadError` 非空：
     - 无上次成功快照：显示 `role="alert"` 错误行（`text-xs text-destructive`，可用常量或「协作授权加载失败」）+「重试」按钮，**不要**显示「这篇内容通过协作空间与你共享。」假空态。
     - 有上次成功快照：保留列表，并在上方/下方显示错误行 +「重试」。
   - 真·空（成功且 `rows.length === 0` 且无 loadError）才显示原空态文案。
   - 样式只用少量 Tailwind；**不改 `globals.css`**；不加 toast。
3. **勿做**：不改 InviteSection / WorkspaceGrantsSection / TransferOwnershipSection / 公开链接 / transfer RPC / invite API / e2e / 其它分享文件；不改 `workspaces` 名称查询丢 error 的降级行为。

## 执行步骤（按顺序，一步做完再做下一步）
1. `git checkout master && git pull origin master`（osxkeychain 挂起就用 `git -c 'credential.helper=!gh auth git-credential' pull origin master`），确认 HEAD 为 `b08dea5` 或更新；`git checkout -b fix/share-collaborator-grants-load-honesty`。**提交时只 add 本任务业务文件与本目录 PROGRESS.md**；其它未跟踪 `docs/handoff/*` 以及别的目录里未提交的 PROGRESS.md 改动保持不动。
2. 核对背景 1–3 是否属实，结果写入 PROGRESS.md。若已修好则说明并停止。
3. 新增 `lib/share/collaborator-grants-load.ts` + 单测；再改 `resource-share-dialog.tsx` 的 CollaboratorGrants。
4. 本地验证（仓库根目录）：
   - `corepack pnpm -C apps/web exec tsc --noEmit`
   - `corepack pnpm -C apps/web lint`
   - `corepack pnpm -C apps/web exec vitest run`（全量）
   记录退出码与 vitest 通过数（基线 **2055 passed / 2 skipped**，本任务应至少 +4）。不在本地跑 e2e。
5. 提交 → push → `gh pr create` → 等 CI 五项（verify / db-test / e2e-test / sw-e2e / collab-e2e）全绿 → `gh pr merge --squash --delete-branch` → 本地切回 master 并 pull。不 force push、不直推 master。每步追加 PROGRESS.md。CI 若失败：看日志修复后再推（普通 push），同一失败修两次仍不行就写 HANDOFF.md 退出。gh/GitHub API 偶发 EOF 属网络抖动，间隔重试即可。
6. **合并后不要再开只改 PROGRESS.md 的文档 PR**：合并后的最终状态写进本地 PROGRESS.md 即可（保持未提交），然后**退出进程**。

## 完成定义
- PR 已 squash 合并进 master，本地 master 已同步，进程已退出。
- CollaboratorGrants 加载失败不再伪装成「这篇内容通过协作空间与你共享」：显示错误 + 重试；曾成功时保留旧列表。
- 新增纯函数 + 单测；未改勿做清单里的文件。
- tsc / lint / vitest 全绿；CI 五项全绿。

## 额度/限流
若额度剩约 3% 或遇限流/配额报错：写 HANDOFF.md + PROMPT.md（含已完成步骤、未完成步骤、确切文件与命令）后退出，不要硬撑。
