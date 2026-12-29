# 任务：分享对话框「邀请协作者」工作区列表加载失败被静默吞成「只有新建」（规划：五狗；执行：ZCode）

仓库 /Users/k/Documents/ZCode/Organize，基线 master `0a30b85`（#401 侧边栏笔记树已合并）。只做下面这件事，不要扩大范围。

## 背景
`docs/design/migration-plan.md` 测试矩阵「data & network」：失败可重试、不假装成功、状态配文字。#381–#401 已修完多处同类问题。分享面板上方「协作空间」段（`WorkspaceGrantsSection`）已诚实处理 `loadError`，但下方 **InviteSection** 仍吞错。

规划方核查（基线 `0a30b85`，`apps/web/components/share/resource-share-dialog.tsx`）：

1. **InviteSection 加载**（约 323–337 行 `useEffect`）：`const { data } = await supabase.from("workspaces").select("id, name, kind").order(...)` 只取 `data`、丢掉 `error`，再 `(data || []).filter(ws => ws.kind === "team")` 写入 `teamWorkspaces`。查询失败时 `data` 为 null → 过滤成空数组 → 下拉只剩「新建协作空间…」，并默认 `workspaceChoice = "__new__"`。用户会以为自己没有协作空间——在撒谎。
2. 上方 WorkspaceGrantsSection（约 168–184 行）已对 `wsErr`/`grantErr` 抛错并展示 `loadError`，可作对照；**本任务不要改** WorkspaceGrantsSection / TransferSection / 公开链接段。
3. TransferSection（约 684 行附近）注释写明「候选加载失败按空集处理」——属另一问题，**本任务不要改**。

## 目标
1. **新增纯函数**（建议路径）：`apps/web/lib/share/invite-workspaces-load.ts` + `invite-workspaces-load.test.ts`（目录已有 `lib/share/`，可直接加文件）。
   - 类型：`InviteWorkspaceRow = { id: string; name: string; kind: string }`（与组件内 `WorkspaceRow` 对齐即可）。
   - `nextInviteWorkspacesAfterLoad({ previous, data, error })` → `{ workspaces: InviteWorkspaceRow[]; loadError: string | null; preferredChoice: string }`：
     - 成功（`error` 为假值）→ `workspaces` = `(data ?? [])` 中 `kind === "team"` 的项（保持原顺序），`loadError = null`，`preferredChoice` = 若有 team 则取第一个 id，否则 `"__new__"`。
     - 失败 → `workspaces = previous`（同引用；首次失败时 previous 为空数组），`loadError` = `INVITE_WORKSPACES_LOAD_ERROR_MESSAGE`（如 `"协作空间加载失败"`），`preferredChoice` 保持调用方可决定（纯函数可返回 previous 非空时第一个 id，否则 `"__new__"`，或返回 null 让组件不改 choice——任选一种并在单测写清）。
   - 单测至少 4 个：成功过滤只留 team、成功 data null → 空数组 + `__new__`、失败有 previous → 同引用 + 错误文案、失败 previous 空 → 空数组 + 错误文案。
2. **组件改动**（仅 `InviteSection` 内）：
   - 新增 `workspacesLoadError` state；mount 的 `useEffect` 解构 `{ data, error }`，走纯函数：成功时 `setTeamWorkspaces` + 设 `workspaceChoice`；失败时**不覆盖**已有 `teamWorkspaces`（若曾成功），只 `setWorkspacesLoadError`。
   - 渲染：在「邀请协作者」标题下或空间 Select 旁，若 `workspacesLoadError` 非空，显示一行小字（`text-sm text-muted-foreground` 或 `text-destructive`，`role="alert"`）+「重试」按钮（重新跑同一加载逻辑）。失败时仍可显示「新建协作空间…」（不阻塞邀请），但绝不能把失败伪装成「没有已有空间」。
   - 样式只用少量 Tailwind；**不改 `globals.css`**；不加 toast（上方段已用行内错误）。
3. **勿做**：不改 WorkspaceGrantsSection / TransferSection / 公开链接 / `find_user_by_email` / invite API / create_workspace RPC 调用语义、其它分享文件、e2e、侧边栏 `useHasTeamWorkspaces`。

## 执行步骤（按顺序，一步做完再做下一步）
1. `git checkout master && git pull origin master`（osxkeychain 挂起就用 `git -c 'credential.helper=!gh auth git-credential' pull origin master`），确认 HEAD 为 `0a30b85` 或更新；`git checkout -b fix/share-invite-workspaces-load-honesty`。**提交时只 add 本任务业务文件与本目录 PROGRESS.md**；其它未跟踪 `docs/handoff/*` 保持未跟踪。
2. 核对背景 1–3 是否属实，结果写入 PROGRESS.md。若已修好则说明并停止。
3. 新增 `lib/share/invite-workspaces-load.ts` + 单测；再改 `resource-share-dialog.tsx` 的 InviteSection。
4. 本地验证（仓库根目录）：
   - `corepack pnpm -C apps/web exec tsc --noEmit`
   - `corepack pnpm -C apps/web lint`
   - `corepack pnpm -C apps/web exec vitest run`（全量）
   记录退出码与 vitest 通过数（基线 **2029 passed / 2 skipped**，本任务应至少 +4）。不在本地跑 e2e。
5. 提交 → push → `gh pr create` → 等 CI 五项（verify / db-test / e2e-test / sw-e2e / collab-e2e）全绿 → `gh pr merge --squash --delete-branch` → 本地切回 master 并 pull。不 force push、不直推 master。每步追加 PROGRESS.md。CI 若失败：看日志修复后再推（普通 push），同一失败修两次仍不行就写 HANDOFF.md 退出。gh/GitHub API 偶发 EOF 属网络抖动，间隔重试即可。
6. **合并后不要再开只改 PROGRESS.md 的文档 PR**：合并后的最终状态写进本地 PROGRESS.md 即可（保持未提交），然后退出进程。

## 完成定义
- PR 已 squash 合并进 master，本地 master 已同步，进程已退出。
- InviteSection 工作区查询失败不再伪装成「没有协作空间」：显示错误 + 重试；曾成功时保留旧列表。
- 新增纯函数 + 单测；未改 WorkspaceGrantsSection / TransferSection / API / e2e / globals.css。
- tsc / lint / vitest 全绿；CI 五项全绿。

## 额度/限流
若额度剩约 3% 或遇限流/配额报错：写 HANDOFF.md + PROMPT.md（含已完成步骤、未完成步骤、确切文件与命令）后退出，不要硬撑。
