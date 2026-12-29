# 任务：协作空间页成员昵称加载失败被伪装成「未设置昵称」（规划：五狗；执行：Kimi K3Max）

**执行 Agent：Kimi（`kimi-code/k3` + thinking.effort=max，即 K3Max）**。Codex 约到 2026-10-22 前不可用。难度：小补丁（一个纯函数 + `useWorkspaces` / spaces 页接线 + 失败 UI 与真·无昵称区分；顺带修刷新失败藏掉旧列表）。

仓库 `/Users/k/Documents/ZCode/Organize`，基线 master `c7072ea`（#429 share-public-link-load-honesty 已由 Kimi K3Max 合并）。只做下面这件事，不要扩大范围。

## 背景
`docs/design/migration-plan.md` 测试矩阵「data & network」：失败可重试、不假装成功、状态配文字。#381–#429 已修完大量列表/对话框/侧栏/设置/分享的同类问题（含分享对话框协作者空间名称 #407）。规划方核查发现**协作空间管理页**仍有两处不诚实：

1. **属实**。`apps/web/hooks/use-workspaces.ts` 的 `refresh`（约 73–81 行）：`user_profiles` 查询**只解构 `data`，丢掉 `error`**；随后 `buildWorkspaceRows(..., profileRows || [], ...)`。名称查询失败时每位成员 `displayName` 为 null → `spaces/page.tsx` MemberRow 渲染 `member.displayName || "未设置昵称"`（约 410 行），**把加载失败伪装成用户真的没设昵称**。对照：`lib/share/collaborator-workspace-names-load.ts`（#407）在授权行已成功时仍展示列表，并单独给出名称失败 `loadError`。
2. **属实**。同 hook：workspaces / workspace_members 主查询失败时 `catch` 只 `setError(...)`、**不清空** `workspaces`（旧快照仍在 state），但 `apps/web/app/(main)/spaces/page.tsx`（约 114–122 行）是 `error ? 错误块 : 空态/列表`——刷新失败时**整页只剩错误、把上次成功的空间列表藏掉**。对照其它 load-honesty：有快照时保留列表 + 行内/顶栏错误 + 重试。
3. **不在本任务**：Invite / 分享对话框 / 侧栏 `useHasTeamWorkspaces`（#416 已诚实）/ 建空间 RPC / 成员改角色·移出·移交 / e2e / `globals.css`。

## 目标
1. **新增纯函数**：`apps/web/lib/collab/member-names-load.ts` + `member-names-load.test.ts`（`lib/collab/` 已有 `workspace.ts`；**不要**把本逻辑塞进 `workspace.ts` 的 `buildWorkspaceRows`——装配与失败裁决分开，便于单测）。
   - 常量 `SPACES_MEMBER_NAMES_LOAD_ERROR_MESSAGE = "成员昵称加载失败，请重试"`（或等价中文）。
   - `nextMemberProfilesAfterLoad({ previousProfiles, data, error })` → `{ profiles: { id: string; display_name: string | null; avatar_url: string | null }[]; loadError: string | null }`：
     - **成功**（`error` 假值且 `data !== null`）→ `profiles = data`（允许空数组），`loadError = null`。
     - **失败**（`error` 真值或 `data === null`）→ `profiles = previousProfiles`（保留上次成功快照；首屏 previous 为空数组），`loadError` = `error?.message?.trim()` 或回退常量。
   - 单测至少 5 个：成功替换清错；失败保留 previous + loadError；message 空白回退常量；`data: null` 无 error 也算失败；成功空数组是真空态无错。
2. **Hook 改动**（`apps/web/hooks/use-workspaces.ts` 的 `useWorkspaces` only；**不要**改 `useHasTeamWorkspaces`）：
   - 新增 `namesLoadError: string | null` 状态（与主 `error` 分开），并在返回值里导出。
   - `user_profiles` 查询解构 `error`；结果交 `nextMemberProfilesAfterLoad`（用 `useRef` 存上次成功的 profiles 快照）；把 plan.profiles 传给 `buildWorkspaceRows`；`setNamesLoadError(plan.loadError)`；无 namesLoadError 时同步 ref。
   - **主查询失败**（workspaces / members throw）：`setError(...)`；**不要** `setWorkspaces([])`（保持现状即可）；确保调用方可区分「有旧列表的刷新失败」与「从未成功」。
   - 未登录早退：清 workspaces / myUserId / namesLoadError / error 合理清空即可。
3. **页面改动**（仅 `apps/web/app/(main)/spaces/page.tsx`）：
   - 解构 `namesLoadError`（及既有 `error` / `workspaces` / `refresh`）。
   - **主 `error` UI**：若 `workspaces.length > 0`，在列表上方显示 `role="alert"` 错误行 +「重试」（调 `refresh`），**仍渲染**原列表；仅当 `workspaces.length === 0` 时保持现有整页错误空态 + 重试。
   - **`namesLoadError`**：非空时在列表区域上方（或每个卡片 header 附近统一一处即可）显示 `role="alert"` + `text-xs text-destructive` 文案（常量）+「重试」；成员行仍可用「未设置昵称」作**真·缺名**回退（有快照的名字应继续显示）。
   - 样式只用少量 Tailwind；**不改 `globals.css`**。
4. **勿做**：不改 `useHasTeamWorkspaces` / 分享对话框 / Invite RPC / 成员管理写路径 / `buildWorkspaceRows` 签名（可继续吃 profiles 数组）/ e2e / 其它页面；不新增依赖；不做组件渲染测试。

## 执行步骤（按顺序，一步做完再做下一步）
1. `git checkout master && git pull origin master`（osxkeychain 挂起就用 `git -c 'credential.helper=!gh auth git-credential' pull origin master`），确认 HEAD 为 `c7072ea` 或更新；`git checkout -b fix/spaces-member-names-load-honesty`。**提交时只 add 本任务业务文件与本目录 PROGRESS.md**；其它未跟踪 `docs/handoff/*` 以及别的目录里未提交的 PROGRESS.md 改动保持不动。
2. 核对背景 1–3 是否属实，结果写入 PROGRESS.md。若已修好则说明并停止。
3. 新增 `lib/collab/member-names-load.ts` + 单测；再改 `use-workspaces.ts` 与 `spaces/page.tsx`。
4. 本地验证（仓库根目录）：
   - `corepack pnpm -C apps/web exec tsc --noEmit`
   - `corepack pnpm -C apps/web lint`
   - `corepack pnpm -C apps/web exec vitest run`（全量）
   记录退出码与 vitest 通过数（基线 **2197 passed / 2 skipped**，本任务应至少 +5）。不在本地跑 e2e。
5. 提交 → push → `gh pr create` → 等 CI 五项（verify / db-test / e2e-test / sw-e2e / collab-e2e）全绿 → `gh pr merge --squash --delete-branch` → 本地切回 master 并 pull。不 force push、不直推 master。每步追加 PROGRESS.md。CI 若失败：看日志修复后再推（普通 push），同一失败修两次仍不行就写 HANDOFF.md 退出。gh/GitHub API 偶发 EOF 属网络抖动，间隔重试即可。合并时若本地 PROGRESS.md 未提交改动卡住切分支：先 stash 本文件再切 master / 删分支，最后 stash pop。
6. **合并后不要再开只改 PROGRESS.md 的文档 PR**：合并后的最终状态写进本地 PROGRESS.md 即可（保持未提交），然后**退出进程**。

## 完成定义
- PR 已 squash 合并进 master，本地 master 已同步，进程已退出。
- `user_profiles` 失败不再静默把成员全显示成「未设置昵称」而无失败提示；有旧 profiles 快照时保留昵称 + 错误 + 重试。
- 主列表刷新失败且已有 workspaces 快照时保留列表 + 错误 + 重试，不再整页只剩错误块。
- 新增纯函数 + 单测；未改勿做清单里的文件。
- tsc / lint / vitest 全绿；CI 五项全绿。

## 额度/限流
若额度剩约 3% 或遇限流/配额报错：写 HANDOFF.md + PROMPT.md（含已完成步骤、未完成步骤、确切文件与命令）后退出，不要硬撑。
