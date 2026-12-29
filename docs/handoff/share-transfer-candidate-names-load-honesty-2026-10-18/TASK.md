# 任务：移交属主候选「协作者名称」查询失败被静默回退成显示名「协作者」（规划：五狗；执行：ZCode）

**执行 Agent：ZCode（GLM-5.3）**。Codex 约到 2026-10-22 前不可用，故本任务派给 ZCode，不用 Codex / Kimi。

仓库 `/Users/k/Documents/ZCode/Organize`，基线 master `aec2e7d`（#407 share-collaborator-workspace-names-load-honesty 已合并）。只做下面这件事，不要扩大范围。

## 背景
`docs/design/migration-plan.md` 测试矩阵「data & network」：失败可重试、不假装成功、状态配文字。#381–#407 已修完多处同类问题；#403 已让 TransferOwnershipSection 的 ACL / members 主流水线失败诚实（错误 + 重试，不再伪装成「还没有可移交的协作者」），但 **`user_profiles` 名称查询**仍丢 `error`。#403 PROGRESS 明确留下 follow-up：「有候选但名字缺失」可单独立项——与 #406→#407（CollaboratorGrants ACL → workspaces 名称）同构。

规划方核查（基线 `aec2e7d`，`apps/web/components/share/resource-share-dialog.tsx` TransferOwnershipSection `loadCandidates` ≈ 779–787 行）：

1. **属实**。ACL + members 成功且 `userIds.length > 0` 时：`const { data: profileRows } = await supabase.from("user_profiles").select("user_id, display_name").in("user_id", userIds);` —— **只解构 `data`，丢掉 `error`**；`names = new Map((profileRows || []).map(...))`；组装 `assembled = userIds.map((uid) => ({ user_id: uid, name: names.get(uid) ?? null }))`。名称查询失败时全部候选 `name: null`，UI 用 `c.name || "协作者"`（≈ 885 行）全部显示「协作者」，与「用户真未设昵称」不可区分——在撒谎。且 `failed` 仍为 false，`nextTransferCandidatesAfterLoad` 走成功分支，**无任何 loadError / 重试**。
2. ✅ ACL / members 主失败路径已由 #403 诚实（`nextTransferCandidatesAfterLoad` + `candidatesLoadError` / 重试 + `candidatesRef` 快照）；**本任务不要重做主流水线失败逻辑**。
3. InviteSection / WorkspaceGrantsSection / CollaboratorGrants / 公开链接已诚实，**本任务不要改**。

## 目标
1. **新增纯函数**：`apps/web/lib/share/transfer-candidate-names-load.ts` + `transfer-candidate-names-load.test.ts`（`lib/share/` 已存在；**不要**把本逻辑塞进 `transfer-candidates-load.ts`——那是候选主加载，形状不同；对标 #407 的 `collaborator-workspace-names-load.ts`）。
   - 输入形状建议（可微调，保持可测）：`userIds: string[]`（或已组装的 `{ user_id }[]`）、`nameById: Map<string, string | null> | Record<string, string | null>`（或 `nameRows: { user_id: string; display_name: string | null }[]`）、`error: unknown`。
   - 常量 `TRANSFER_CANDIDATE_NAMES_LOAD_ERROR_MESSAGE = "协作者名称加载失败"`。
   - `nextTransferCandidateNamesAfterLoad(...)` → `{ candidates: TransferCandidate[]; loadError: string | null }`：
     - **成功**（`error` 为假值）→ 按 `userIds` 顺序组装 `candidates`（`name = names.get(id) ?? null`，真·缺名仍可 null），`loadError = null`。
     - **失败**（名称查询 error）→ 仍按顺序组装 `candidates`（name 全 null 或能取到的照取——**不要清空候选列表**），`loadError` = 常量。
   - 可从 `transfer-candidates-load.ts` **import 类型** `TransferCandidate`，不要复制一份接口。
   - 单测至少 4 个：成功有名 / 成功缺名 null 无错 / 失败仍出 candidates + 错误文案 / 失败且 userIds 为空 → 空数组 + 错误文案（或等价边界）。
2. **组件改动**（仅 `TransferOwnershipSection` 内 `loadCandidates` 的 `user_profiles` 名称段）：
   - 解构 `error`（如 `const { data: profileRows, error: profileErr } = ...`）。
   - ACL + members 成功拿到 `userIds` 后，把 ids + 名称结果交给上述纯函数；`profileErr` 真值走失败分支。
   - **名称失败时**：仍 `setCandidates(next.candidates)`（有候选可看），并 `setCandidatesLoadError(next.loadError)`；**仍更新** `candidatesRef`（成员列表已成功，快照应含这些候选，便于后续主失败时保留）。
   - **主流水线失败路径不变**：`grantErr` / `memberErr` / throw 继续走 `nextTransferCandidatesAfterLoad`，不要用名称纯函数覆盖。
   - 渲染：已有 `candidatesLoadError` +「重试」行即可复用——名称失败且有 candidates 时列表下方出现错误行；不要新 toast、不改 `globals.css`；缺名 UI 回退仍用 `c.name || "协作者"`。
3. **勿做**：不改 InviteSection / WorkspaceGrantsSection / CollaboratorGrants / 公开链接 / transfer RPC / invite API / e2e / 其它分享文件；不重写 #403 的主失败 UI；不把缺名回退改成空白或抛掉整表候选。

## 执行步骤（按顺序，一步做完再做下一步）
1. `git checkout master && git pull origin master`（osxkeychain 挂起就用 `git -c 'credential.helper=!gh auth git-credential' pull origin master`），确认 HEAD 为 `aec2e7d` 或更新；`git checkout -b fix/share-transfer-candidate-names-load-honesty`。**提交时只 add 本任务业务文件与本目录 PROGRESS.md**；其它未跟踪 `docs/handoff/*` 以及别的目录里未提交的 PROGRESS.md 改动保持不动。
2. 核对背景 1–3 是否属实，结果写入 PROGRESS.md。若已修好则说明并停止。
3. 新增 `lib/share/transfer-candidate-names-load.ts` + 单测；再薄改 `resource-share-dialog.tsx` 的 TransferOwnershipSection 名称查询段。
4. 本地验证（仓库根目录）：
   - `corepack pnpm -C apps/web exec tsc --noEmit`
   - `corepack pnpm -C apps/web lint`
   - `corepack pnpm -C apps/web exec vitest run`（全量）
   记录退出码与 vitest 通过数（基线 **2065 passed / 2 skipped**，本任务应至少 +4）。不在本地跑 e2e。
5. 提交 → push → `gh pr create` → 等 CI 五项（verify / db-test / e2e-test / sw-e2e / collab-e2e）全绿 → `gh pr merge --squash --delete-branch` → 本地切回 master 并 pull。不 force push、不直推 master。每步追加 PROGRESS.md。CI 若失败：看日志修复后再推（普通 push），同一失败修两次仍不行就写 HANDOFF.md 退出。gh/GitHub API 偶发 EOF 属网络抖动，间隔重试即可。合并时若本地 PROGRESS.md 未提交改动卡住切分支：先 stash 本文件再切 master / 删分支，最后 stash pop（#406/#407 已踩过）。
6. **合并后不要再开只改 PROGRESS.md 的文档 PR**：合并后的最终状态写进本地 PROGRESS.md 即可（保持未提交），然后**退出进程**。

## 完成定义
- PR 已 squash 合并进 master，本地 master 已同步，进程已退出。
- TransferOwnershipSection 名称查询失败不再静默全部显示成「协作者」而无任何失败提示：有候选时保留列表 + `role="alert"` 错误行 +「重试」。
- 新增纯函数 + 单测；未改勿做清单里的文件；主流水线失败路径行为与 #403 一致。
- tsc / lint / vitest 全绿；CI 五项全绿。

## 额度/限流
若额度剩约 3% 或遇限流/配额报错：写 HANDOFF.md + PROMPT.md（含已完成步骤、未完成步骤、确切文件与命令）后退出，不要硬撑。
