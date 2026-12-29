# 任务：分享对话框「移交属主」候选协作者加载失败被静默吞成「还没有可移交的协作者」（规划：五狗；执行：ZCode）

**执行 Agent：ZCode（GLM-5.3）**。Codex 约到 2026-10-22 前不可用，故本任务派给 ZCode，不用 Codex / Kimi。

仓库 `/Users/k/Documents/ZCode/Organize`，基线 master `6d04193`（#402 share-invite-workspaces-load-honesty 已合并）。只做下面这件事，不要扩大范围。

## 背景
`docs/design/migration-plan.md` 测试矩阵「data & network」：失败可重试、不假装成功、状态配文字。#381–#402 已修完多处同类问题。分享面板上方 WorkspaceGrantsSection 与 InviteSection（#402）已诚实处理加载失败，但下方 **TransferOwnershipSection** 仍把失败伪装成空候选——#402 PROGRESS 明确留作 follow-up。

规划方核查（基线 `6d04193`，`apps/web/components/share/resource-share-dialog.tsx`）：

1. **TransferOwnershipSection 加载**（约 675–730 行 `useEffect`）：串行查 `resource_acl` → `workspace_members` → `user_profiles`。`grantErr` / `memberErr` 会 `throw`，落入 `catch { // 候选加载失败按空集处理…; setCandidates([]); }`（约 720–722 行）。查询失败 → `candidates = []` → 渲染空态文案 **「还没有可移交的协作者。先在上方邀请并把对方设为「可编辑」。」**（约 768–771 行）。用户会以为没有可移交对象——在撒谎。
2. 合法空态（无 editor 授权空间 / 成员过滤后只剩自己）走 early-return `setCandidates([])`，**不是**本任务要改的失败路径；失败与真·空必须可区分。
3. `user_profiles` 查询目前丢掉 `error`、用 `data || []` 回退显示名（约 709–715 行）——属「有候选但名字缺失」，**本任务可不改**（仍可成功出候选）；焦点是 catch 吞错。
4. InviteSection / WorkspaceGrantsSection / 公开链接段已诚实，**本任务不要改**。

## 目标
1. **新增纯函数**（建议路径）：`apps/web/lib/share/transfer-candidates-load.ts` + `transfer-candidates-load.test.ts`（目录已有 `lib/share/`，可直接加文件）。
   - 类型：`TransferCandidate = { user_id: string; name: string | null }`（与组件内 `CandidateUser` 对齐）。
   - `nextTransferCandidatesAfterLoad({ previous, data, error })` → `{ candidates: TransferCandidate[]; loadError: string | null }`：
     - 成功（`error` 为假值）→ `candidates = data ?? []`（保持顺序），`loadError = null`。
     - 失败 → `candidates = previous`（同引用；首次失败时 previous 为空数组），`loadError` = `TRANSFER_CANDIDATES_LOAD_ERROR_MESSAGE`（如 `"可移交协作者加载失败"`）。
   - 单测至少 4 个：成功有数据、成功 data null/空 → 空数组无错误、失败有 previous → 同引用 + 错误文案、失败 previous 空 → 空数组 + 错误文案。
2. **组件改动**（仅 `TransferOwnershipSection` 内）：
   - 新增 `candidatesLoadError` state；可选 `candidatesRef` / 上次成功快照，供重试失败时作 `previous`。
   - 把 mount 加载抽成可重入函数（`loadCandidates` useCallback）：整条流水线成功时把组装好的 `CandidateUser[]` 交给纯函数（`error: null`）；任一 `throw` / 查询失败时走纯函数失败分支（**不覆盖**已有 `candidates`）。
   - 渲染：`loading` 仍转圈；若 `candidatesLoadError` 非空：
     - 无上次成功快照：显示 `role="alert"` 错误行（`text-xs text-destructive`）+「重试」按钮，**不要**显示「还没有可移交的协作者…」假空态。
     - 有上次成功快照：保留 Select + 移交按钮，并在旁/下方显示错误行 +「重试」。
   - 真·空（成功且 `candidates.length === 0` 且无 loadError）才显示原空态文案。
   - 样式只用少量 Tailwind；**不改 `globals.css`**；不加 toast；移交 RPC / confirm 逻辑不动。
3. **勿做**：不改 InviteSection / WorkspaceGrantsSection / 公开链接 / transfer RPC 语义 / invite API / e2e / 其它分享文件。

## 执行步骤（按顺序，一步做完再做下一步）
1. `git checkout master && git pull origin master`（osxkeychain 挂起就用 `git -c 'credential.helper=!gh auth git-credential' pull origin master`），确认 HEAD 为 `6d04193` 或更新；`git checkout -b fix/share-transfer-candidates-load-honesty`。**提交时只 add 本任务业务文件与本目录 PROGRESS.md**；其它未跟踪 `docs/handoff/*` 保持未跟踪。
2. 核对背景 1–4 是否属实，结果写入 PROGRESS.md。若已修好则说明并停止。
3. 新增 `lib/share/transfer-candidates-load.ts` + 单测；再改 `resource-share-dialog.tsx` 的 TransferOwnershipSection。
4. 本地验证（仓库根目录）：
   - `corepack pnpm -C apps/web exec tsc --noEmit`
   - `corepack pnpm -C apps/web lint`
   - `corepack pnpm -C apps/web exec vitest run`（全量）
   记录退出码与 vitest 通过数（基线 **2033 passed / 2 skipped**，本任务应至少 +4）。不在本地跑 e2e。
5. 提交 → push → `gh pr create` → 等 CI 五项（verify / db-test / e2e-test / sw-e2e / collab-e2e）全绿 → `gh pr merge --squash --delete-branch` → 本地切回 master 并 pull。不 force push、不直推 master。每步追加 PROGRESS.md。CI 若失败：看日志修复后再推（普通 push），同一失败修两次仍不行就写 HANDOFF.md 退出。gh/GitHub API 偶发 EOF 属网络抖动，间隔重试即可。
6. **合并后不要再开只改 PROGRESS.md 的文档 PR**：合并后的最终状态写进本地 PROGRESS.md 即可（保持未提交），然后退出进程。

## 完成定义
- PR 已 squash 合并进 master，本地 master 已同步，进程已退出。
- TransferOwnershipSection 候选加载失败不再伪装成「还没有可移交的协作者」：显示错误 + 重试；曾成功时保留旧候选列表。
- 新增纯函数 + 单测；未改 InviteSection / WorkspaceGrantsSection / 公开链接 / transfer RPC / e2e / globals.css。
- tsc / lint / vitest 全绿；CI 五项全绿。

## 额度/限流
若额度剩约 3% 或遇限流/配额报错：写 HANDOFF.md + PROMPT.md（含已完成步骤、未完成步骤、确切文件与命令）后退出，不要硬撑。
