# 任务：侧边栏「与我共享 / 协作空间」存在性探测加载失败被伪装成没有（规划：五狗；执行：Kimi K3Max）

**执行 Agent：Kimi（`kimi-code/k3` + thinking.effort=max，即 K3Max）**。Codex 约到 2026-10-22 前不可用。难度：小补丁（一个纯函数 + 两个 presence hooks + sidebar 接线）。

仓库 `/Users/k/Documents/ZCode/Organize`，基线 master `0e748ec`（#415 share-sessions-claimed-load-honesty 已由 Kimi K3Max 合并）。只做下面这件事，不要扩大范围。

## 背景
`docs/design/migration-plan.md` 测试矩阵「data & network」：失败可重试、不假装成功、状态配文字。分享面板 / 资源标签等加载诚实性已修（#381–#415 一带）；侧边栏条件入口的 **存在性探测** 仍失败静默。

规划方核查（基线 `0e748ec`）：

1. **属实（useHasSharedNotes）**。`apps/web/hooks/use-shared-notes.ts` 约 118–142 行：`from("notes").select("id")…limit(1)`；**丢弃** query `error`，只看 `(data||[]).length > 0` 设 `hasShared`。RPC/网络失败时 `data` 为空 → 返回 `false`。
2. **属实（useHasTeamWorkspaces）**。`apps/web/hooks/use-workspaces.ts` 约 96–120 行：同样丢弃 `error`，失败 → `false`。
3. **后果**：侧边栏 `apps/web/components/layout/sidebar.tsx` 约 139–157 行用这两个 boolean 决定是否插入「与我共享」「协作空间」。失败时入口被隐藏，**伪装成用户没有任何共享笔记 / team 协作空间**。
4. **已诚实的对照**：`/shared` 页经 `useSharedNotes`、`/spaces` 页经 `useWorkspaces` 已有 loading/error/refresh；本任务**不要改**那两套列表加载器，只修侧边栏 presence 探测。
5. **合法隐藏**：查询**成功**且 empty（含 mock 后端恒 false）时仍应隐藏入口——这是产品语义，不要改。

## 目标
1. **纯函数**（新建 `apps/web/lib/layout/sidebar-collab-presence-load.ts` + `sidebar-collab-presence-load.test.ts`）：
   - 导出常量（中文 UI 提示）：
     - `SIDEBAR_HAS_SHARED_NOTES_LOAD_ERROR_HINT`（例如「与我共享状态读取失败」）
     - `SIDEBAR_HAS_TEAM_WORKSPACES_LOAD_ERROR_HINT`（例如「协作空间状态读取失败」）
   - 导出类型 `PresenceLoadOutcome = { ok: true; has: boolean } | { ok: false; error: string }`。
   - 导出 `nextSidebarPresenceAfterLoad(previous: boolean | null, outcome: PresenceLoadOutcome): { has: boolean; loadError: string | null }`：
     - ok → `{ has: outcome.has, loadError: null }`
     - 失败 + `previous !== null` → `{ has: previous, loadError: outcome.error }`（**保留上次已知**）
     - 失败 + `previous === null` → `{ has: true, loadError: outcome.error }`（**fail-open**：勿因首次失败把入口藏掉；目标页已有诚实错误态）
   - 单测至少 5 个：成功 true；成功 false；失败保留 previous；`previous === null` 时 fail-open（has=true + error）；error 字符串透传。
2. **Hooks**（改返回类型，不再返回裸 `boolean`）：
   - `useHasSharedNotes` / `useHasTeamWorkspaces` 均改为返回 `{ has: boolean; loadError: string | null; refresh: () => void }`。
   - supabase select 后检查 `error`；成功/失败走纯函数；用 `useRef<boolean | null>` 记上次成功的 `has`。
   - 提供 `refresh`（可 `useCallback` + `useEffect` 首次拉取），供侧边栏「重试」调用。
   - mock / 成功 empty 仍 `has: false`、`loadError: null`（隐藏语义不变）。
3. **sidebar.tsx**（约 139–157 及消费处）：
   - 解构 `has` / `loadError` / `refresh`（可分别命名 shared / team）。
   - `visibleNavItems` 用 `has`（成功 empty 仍隐藏）。
   - 当任一侧 `loadError` 非 null：在一级导航 / 协作条件入口插入区附近显示一行紧凑 `text-xs` destructive 或 muted，用对应 HINT 常量 + 「重试」按钮调对应 `refresh`（两侧都错则可各一行或合并提示两侧重试）。
   - 不要改其它 sidebar 区块（笔记树、标签、任务等）。
4. **勿做**：不改 `useSharedNotes` / `useWorkspaces` 列表加载器；不改 `/shared`、`/spaces` 页；不改 mobile nav（无 call site）；不改 globals.css、e2e、API、其它 sidebar 段；不新增依赖；不做组件渲染测试（只测纯函数）。

## 执行步骤（按顺序）
1. `git checkout master && git pull origin master`（osxkeychain 挂起用 `git -c 'credential.helper=!gh auth git-credential' pull origin master`），确认 HEAD 为 `0e748ec` 或更新；`git checkout -b fix/sidebar-collab-presence-load-honesty`。提交只 add 本任务业务文件与本目录 PROGRESS.md。
2. 核对背景 1–5，写入 PROGRESS.md。若已修好则说明并停止。
3. 新建纯函数 + 单测；再改两个 hooks 与 `sidebar.tsx`。
4. 本地验证（仓库根）：
   - `corepack pnpm -C apps/web exec tsc --noEmit`
   - `corepack pnpm -C apps/web lint`
   - `corepack pnpm -C apps/web exec vitest run`（全量）
   记录退出码与 vitest 通过数（基线 **2115 passed / 2 skipped**，本任务应至少 +5）。不跑 e2e。
5. 提交 → push → `gh pr create` → 等 CI 五项（verify / db-test / e2e-test / sw-e2e / collab-e2e）全绿 → `gh pr merge --squash --delete-branch` → 本地切 master 并 pull。不 force push、不直推 master。合并时 PROGRESS.md 卡住就 stash → 切 master → pop；远端分支没删就 `git push origin --delete <分支>`。
6. **合并后不要开只改 PROGRESS.md 的文档 PR**；最终状态写本地 PROGRESS.md 后**退出进程**。

## 完成定义
- PR 已 squash 合并进 master，本地 master 已同步，进程已退出。
- presence 查询失败时不再伪装成「没有」；保留上次 has 或 fail-open；显示提示 + 重试；成功 empty 仍隐藏。
- 纯函数 + ≥5 单测；未改勿做清单文件。
- tsc / lint / vitest 全绿；CI 五项全绿。

## 额度/限流
若额度剩约 3% 或遇限流/配额报错：写 HANDOFF.md + PROMPT.md（含已完成/未完成步骤、确切文件与命令）后退出，不要硬撑。
