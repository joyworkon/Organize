# 任务：CollaboratorGrants「协作空间名称」查询失败被静默回退成显示名「协作空间」（规划：五狗；执行：ZCode）

**执行 Agent：ZCode（GLM-5.3）**。Codex 约到 2026-10-22 前不可用，故本任务派给 ZCode，不用 Codex / Kimi。

仓库 `/Users/k/Documents/ZCode/Organize`，基线 master `7c807b5`（#406 share-collaborator-grants-load-honesty 已合并）。只做下面这件事，不要扩大范围。

## 背景
`docs/design/migration-plan.md` 测试矩阵「data & network」：失败可重试、不假装成功、状态配文字。#381–#406 已修完多处同类问题；#406 已让 CollaboratorGrants 的 `resource_acl` 加载失败诚实（错误 + 重试，不再伪装成「这篇内容通过协作空间与你共享」），但 **workspaces 名称查询**仍丢 `error`。

规划方核查（基线 `7c807b5`，`apps/web/components/share/resource-share-dialog.tsx` CollaboratorGrants ≈ 615–621 行）：

1. **属实**。ACL 成功且 `wsIds.length > 0` 时：`const { data: wsRows } = await supabase.from("workspaces").select("id, name").in("id", wsIds);` —— **只解构 `data`，丢掉 `error`**；`for (const ws of wsRows || []) names.set(...)`；组装时 `wsName: names.get(row.workspace_id) || "协作空间"`。名称查询失败时全部行显示「协作空间」，与「空间真名叫协作空间」或「查不到 id」不可区分——在撒谎。
2. ✅ ACL 主查询失败路径已由 #406 诚实（`nextCollaboratorGrantsAfterLoad` + `loadError` / 重试）；**本任务不要重做 ACL 失败逻辑**。
3. 属主侧 InviteSection / WorkspaceGrantsSection / TransferOwnershipSection / 公开链接已诚实，**本任务不要改**。

本任务是 #406 PROGRESS 明确留下的 follow-up：「有授权行但名字缺失」可单独立项。

## 目标
1. **新增纯函数**：`apps/web/lib/share/collaborator-workspace-names-load.ts` + `collaborator-workspace-names-load.test.ts`（`lib/share/` 已存在；**不要**把本逻辑塞进 `collaborator-grants-load.ts`——那是 ACL 主加载，形状不同）。
   - 输入形状建议（可微调，保持可测）：`grantRows: { workspace_id: string; access_role: string }[]`、`nameById: Map<string, string> | Record<string, string>`（或 `nameRows: { id: string; name: string }[]`）、`error: unknown`。
   - 常量 `COLLABORATOR_WORKSPACE_NAMES_LOAD_ERROR_MESSAGE = "协作空间名称加载失败"`。
   - `nextCollaboratorWorkspaceNamesAfterLoad(...)` → `{ rows: CollaboratorGrantRow[]; loadError: string | null }`：
     - **成功**（`error` 为假值）→ 按 grant 顺序组装 `rows`（`wsName = names.get(id) || "协作空间"` 作真·缺名回退仍可保留），`loadError = null`。
     - **失败**（名称查询 error）→ 仍按 grant 顺序组装 `rows`（缺名回退「协作空间」——授权行本身已成功，不要清空列表），`loadError` = 常量。
   - 可从 `collaborator-grants-load.ts` **import 类型** `CollaboratorGrantRow`，不要复制一份接口。
   - 单测至少 4 个：成功有名 / 成功缺名回退「协作空间」无错 / 失败仍出 rows + 错误文案 / 失败且 grant 为空 → 空数组 + 错误文案（或等价边界）。
2. **组件改动**（仅 `CollaboratorGrants` 内 `loadGrants` 的 workspaces 名称段）：
   - 解构 `error`（如 `const { data: wsRows, error: wsErr } = ...`）。
   - ACL 成功后，把 grant 行 + 名称结果交给上述纯函数；`wsErr` 真值走失败分支。
   - **名称失败时**：仍 `setRows(next.rows)`（有授权列表可看），并 `setLoadError(next.loadError)`；**仍更新** `lastSuccessRef`（ACL 已成功，快照应含这些行，便于后续 ACL 失败时保留）。
   - **ACL 失败路径不变**：继续走 `nextCollaboratorGrantsAfterLoad`，不要用名称纯函数覆盖。
   - 渲染：已有 `loadError` +「重试」行即可复用——名称失败且有 rows 时列表下方出现错误行；不要新 toast、不改 `globals.css`。
3. **勿做**：不改 InviteSection / WorkspaceGrantsSection / TransferOwnershipSection / 公开链接 / transfer RPC / invite API / e2e / 其它分享文件；不重写 #406 的 ACL 失败 UI；不把「协作空间」缺名回退改成空白或抛掉整表。

## 执行步骤（按顺序，一步做完再做下一步）
1. `git checkout master && git pull origin master`（osxkeychain 挂起就用 `git -c 'credential.helper=!gh auth git-credential' pull origin master`），确认 HEAD 为 `7c807b5` 或更新；`git checkout -b fix/share-collaborator-workspace-names-load-honesty`。**提交时只 add 本任务业务文件与本目录 PROGRESS.md**；其它未跟踪 `docs/handoff/*` 以及别的目录里未提交的 PROGRESS.md 改动保持不动。
2. 核对背景 1–3 是否属实，结果写入 PROGRESS.md。若已修好则说明并停止。
3. 新增 `lib/share/collaborator-workspace-names-load.ts` + 单测；再薄改 `resource-share-dialog.tsx` 的 CollaboratorGrants 名称查询段。
4. 本地验证（仓库根目录）：
   - `corepack pnpm -C apps/web exec tsc --noEmit`
   - `corepack pnpm -C apps/web lint`
   - `corepack pnpm -C apps/web exec vitest run`（全量）
   记录退出码与 vitest 通过数（基线 **2060 passed / 2 skipped**，本任务应至少 +4）。不在本地跑 e2e。
5. 提交 → push → `gh pr create` → 等 CI 五项（verify / db-test / e2e-test / sw-e2e / collab-e2e）全绿 → `gh pr merge --squash --delete-branch` → 本地切回 master 并 pull。不 force push、不直推 master。每步追加 PROGRESS.md。CI 若失败：看日志修复后再推（普通 push），同一失败修两次仍不行就写 HANDOFF.md 退出。gh/GitHub API 偶发 EOF 属网络抖动，间隔重试即可。合并时若本地 PROGRESS.md 未提交改动卡住切分支：先 stash 本文件再切 master / 删分支，最后 stash pop（#406 已踩过）。
6. **合并后不要再开只改 PROGRESS.md 的文档 PR**：合并后的最终状态写进本地 PROGRESS.md 即可（保持未提交），然后**退出进程**。

## 完成定义
- PR 已 squash 合并进 master，本地 master 已同步，进程已退出。
- CollaboratorGrants 名称查询失败不再静默全部显示成「协作空间」而无任何失败提示：有授权行时保留列表 + `role="alert"` 错误行 +「重试」。
- 新增纯函数 + 单测；未改勿做清单里的文件；ACL 主失败路径行为与 #406 一致。
- tsc / lint / vitest 全绿；CI 五项全绿。

## 额度/限流
若额度剩约 3% 或遇限流/配额报错：写 HANDOFF.md + PROMPT.md（含已完成步骤、未完成步骤、确切文件与命令）后退出，不要硬撑。
