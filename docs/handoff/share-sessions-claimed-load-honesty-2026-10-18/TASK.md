# 任务：分享公开链接「名额占用概览」加载失败被静默置 null（规划：五狗；执行：Kimi K3Max）

**执行 Agent：Kimi（`kimi-code/k3` + thinking.effort=max，即 K3Max）**。Codex 约到 2026-10-22 前不可用。难度：小补丁（一个纯函数 + PublicLinkSection 接线）。

仓库 `/Users/k/Documents/ZCode/Organize`，基线 master `d10e4ff`（#414 resource-tags-load-honesty 已由 Kimi K3Max 合并）。只做下面这件事，不要扩大范围。

## 背景
`docs/design/migration-plan.md` 测试矩阵「data & network」：失败可重试、不假装成功、状态配文字。分享面板 Invite / WorkspaceGrants / TransferOwnership 等加载诚实性已修（#381–#406 一带）；公开链接段主加载有 `error`，但 **名额占用概览** `list_share_sessions` 仍失败静默。

规划方核查（基线 `d10e4ff`，`apps/web/components/share/resource-share-dialog.tsx` 的 `PublicLinkSection`）：

1. **属实（loadSessions）**。约 1037–1061 行：`supabase.rpc("list_share_sessions", { p_share_id })`；`rpcErr` 时 `setClaimed(null); return`；`catch` 同样 `setClaimed(null)`。注释写「失败只是看不到概览……故静默置 null」。
2. **后果**：`claimed === null` 时，约 1325–1337 行的「已占用 active/limit · 释放」按钮不渲染；说明文案也不附「已进入的网络」。用户在已设 `session_limit` 时看不到占用数与释放入口，**无法区分「查询失败」与「概览尚未/不必展示」**，也不能单独重试会话列表。
3. **合法 null**：尚无 share、或 `session_limit === null`（不限设备）时不展示占用按钮——这是产品语义，**不是**本任务要改的。本任务只让 **RPC/网络失败** 可感知、可重试，并在曾成功过时保留上次 `claimed`。
4. 主 `loadShare` 已有 `setError`；Invite / Grants / Transfer 段已诚实。**本任务不要改**那些区块，也不改 `release_share_sessions` / `patchLimits` / 创建分享语义。

## 目标
1. **纯函数**（新建 `apps/web/lib/share/share-sessions-claimed-load.ts` + `share-sessions-claimed-load.test.ts`）：
   - 导出常量 `SHARE_SESSIONS_CLAIMED_LOAD_ERROR_HINT = "名额占用读取失败，显示可能不准确"`（UI 提示用）。
   - 导出类型 `ShareSessionsClaimed = { active: number; released: number; ips: string[] }`（与组件内 `ClaimedSummary` 对齐）。
   - 导出类型 `ShareSessionsClaimedLoadOutcome = { ok: true; claimed: ShareSessionsClaimed } | { ok: false; error: string }`。
   - 导出 `nextShareSessionsClaimedAfterLoad(previous: ShareSessionsClaimed | null, outcome: ShareSessionsClaimedLoadOutcome): { claimed: ShareSessionsClaimed | null; loadError: string | null }`：
     - ok → `{ claimed: outcome.claimed, loadError: null }`
     - 失败 → `{ claimed: previous, loadError: outcome.error }`（**保留上次成功概览**；从未成功则为 `null` + 错误）。
   - 单测至少 5 个：成功替换并清错；失败保留 previous 同引用（`toBe(previous)`）；从未成功的失败 → null + error；成功时 active=0 合法；失败时 loadError 为传入的 error 字符串。
2. **组件**（仅改 `PublicLinkSection` 内与 `loadSessions` / 名额展示相关部分；可把文件顶层的 `ClaimedSummary` 改为从纯函数类型别名/导入，避免双定义）：
   - 新增 `claimedLoadError: string | null` state；`lastClaimedRef = useRef<ShareSessionsClaimed | null>(null)`。
   - `loadSessions(shareId)`：
     - `!shareId` → `setClaimed(null)`、`setClaimedLoadError(null)`、`lastClaimedRef.current = null`，return。
     - RPC 成功：从 rows 算出 `{ active, released, ips }`（逻辑与现实现一致：未释放=active、已释放计数、active 的去重 ip），`applyOutcome({ ok: true, claimed })`。
     - `rpcErr` / `catch` → `applyOutcome({ ok: false, error: \`名额占用读取失败\` 或带 RPC message })`，**禁止**再无脑 `setClaimed(null)` 覆盖上次成功值。
   - `applyOutcome` 调纯函数；成功时更新 `lastClaimedRef`。
   - **轻量 UI**（公开链接、已设 `session_limit` 的限制卡片内）：当 `claimedLoadError` 时显示一行 `text-xs text-destructive`（或 muted）用常量 `SHARE_SESSIONS_CLAIMED_LOAD_ERROR_HINT`，旁「重试」按钮调 `loadSessions(share.id)`。有上次 `claimed` 时仍显示「已占用 … · 释放」；无上次且失败时**不要**假装「占用未知=0」。
   - `share` 变为 null（撤销公开链接）时清掉 `claimed` / `claimedLoadError` / ref（可在既有 `setShare(null)` 路径顺手清）。
3. **勿做**：不改 InviteSection / WorkspaceGrantsSection / TransferOwnershipSection / 主 loadShare 的 error 路径、releaseSessions 确认文案、API 路由、e2e、globals.css；不新增依赖；不做组件渲染测试（只测纯函数）；不扩到 sidebar 的 `useHasSharedNotes` / `useHasTeamWorkspaces`（另卡）。

## 执行步骤（按顺序）
1. `git checkout master && git pull origin master`（osxkeychain 挂起用 `git -c 'credential.helper=!gh auth git-credential' pull origin master`），确认 HEAD 为 `d10e4ff` 或更新；`git checkout -b fix/share-sessions-claimed-load-honesty`。提交只 add 本任务业务文件与本目录 PROGRESS.md。
2. 核对背景 1–4，写入 PROGRESS.md。若已修好则说明并停止。
3. 新建纯函数 + 单测；再改 `resource-share-dialog.tsx` 的 PublicLinkSection。
4. 本地验证（仓库根）：
   - `corepack pnpm -C apps/web exec tsc --noEmit`
   - `corepack pnpm -C apps/web lint`
   - `corepack pnpm -C apps/web exec vitest run`（全量）
   记录退出码与 vitest 通过数（基线 **2110 passed / 2 skipped**，本任务应至少 +5）。不跑 e2e。
5. 提交 → push → `gh pr create` → 等 CI 五项（verify / db-test / e2e-test / sw-e2e / collab-e2e）全绿 → `gh pr merge --squash --delete-branch` → 本地切 master 并 pull。不 force push、不直推 master。合并时 PROGRESS.md 卡住就 stash → 切 master → pop；远端分支没删就 `git push origin --delete <分支>`。
6. **合并后不要开只改 PROGRESS.md 的文档 PR**；最终状态写本地 PROGRESS.md 后**退出进程**。

## 完成定义
- PR 已 squash 合并进 master，本地 master 已同步，进程已退出。
- 名额占用 RPC 失败时不再静默清空上次概览；显示提示 + 重试；成功行为与合法 null 语义不变。
- 纯函数 + ≥5 单测；未改勿做清单文件。
- tsc / lint / vitest 全绿；CI 五项全绿。

## 额度/限流
若额度剩约 3% 或遇限流/配额报错：写 HANDOFF.md + PROMPT.md（含已完成/未完成步骤、确切文件与命令）后退出，不要硬撑。
