# 任务：收藏按钮读取收藏状态失败时伪装成「未收藏」（规划：五狗；执行：ZCode）

**执行 Agent：ZCode（GLM-5.3）**。Codex 约到 2026-10-22 前不可用，故本任务派给 ZCode，不用 Codex / Kimi。难度：简单 UI 小补丁（单组件 + 一个纯函数）。

仓库 `/Users/k/Documents/ZCode/Organize`，基线 master `6c4cdcf`（#411 task-note-checklist-load-honesty 已合并）。只做下面这件事，不要扩大范围。

## 背景
`docs/design/migration-plan.md` 测试矩阵「data & network」：失败可重试、不假装成功、状态配文字。#381–#411 已修完多处「加载失败伪装成空」的同类问题。

规划方核查（基线 `6c4cdcf`，`apps/web/components/favorite-button.tsx`）：

1. **属实**。`useEffect` 里的 `checkFavorite` 查 `favorites`（`.maybeSingle()`），只解构 `{ data }`，然后 `setIsFavorited(!!data)` + `setHasInitialized(true)`。查询失败 → `data` 为 null → **按钮显示成「未收藏」（空心星）并可点击**。用户若其实已收藏，会看到假的未收藏状态；再点会尝试 insert 重复收藏，得到一个莫名其妙的「操作失败」。
2. 所有调用方（`notes/[id]/page.tsx`、`tasks/[id]/page.tsx`、`library/[id]/page.tsx` 两处、`components/tasks/task-card.tsx`）都不传 `initialFavorited`，所以都会走这条查询。
3. `maybeSingle()` 在「没有这行」时返回 `{ data: null, error: null }`，这是**真的未收藏**，必须继续显示为未收藏；只有 `error` 非空才算读取失败。

## 目标
1. **纯函数**（新建 `apps/web/lib/favorites/favorite-check.ts` + 单测 `apps/web/lib/favorites/favorite-check.test.ts`）：
   - 导出常量 `FAVORITE_CHECK_ERROR_TITLE = "收藏状态读取失败，点击重试"`。
   - 导出 `resolveFavoriteCheck({ data, error })` → `{ ok: true; favorited: boolean } | { ok: false; message: string }`：
     - `error` 非空 → `{ ok: false, message: FAVORITE_CHECK_ERROR_TITLE }`。
     - 否则 → `{ ok: true, favorited: !!data }`（`data: null` 且无 error = 真的未收藏）。
   - 单测至少 4 个：有行 → favorited true；`data: null` 无 error → ok 且 favorited false；有 error → 失败且 message 为常量；有 error 即使 data 非空也算失败。
2. **组件改动**（仅 `apps/web/components/favorite-button.tsx`）：
   - 新增 state `checkFailed`（boolean，默认 false）。把查询逻辑抽成组件内可复用的 `loadFavorite`（`useCallback`，保留 mounted/卸载保护，可用 `useRef` 记录 mounted），`useEffect` 调用它。
   - 查询解构 `{ data, error }` 交 `resolveFavoriteCheck`：
     - 成功 → `setIsFavorited(favorited)`、`setCheckFailed(false)`、`setHasInitialized(true)`。
     - 失败 → **不改 `isFavorited`**，`setCheckFailed(true)`、`setHasInitialized(true)`（按钮可点，用于重试）。
   - `handleToggle` 开头：若 `checkFailed`，则调用 `loadFavorite()` 重试（期间 `isLoading` 为 true），**不做 insert/delete**，重试仍失败时 toast `{ title: FAVORITE_CHECK_ERROR_TITLE, variant: "destructive" }`，然后 return。
   - 按钮 `title` 与 `aria-label`：`checkFailed ? FAVORITE_CHECK_ERROR_TITLE : (isFavorited ? "取消收藏" : "收藏")`。失败态星标不要填充（不要显示成已收藏）。
   - 未登录（`!user`）时的既有行为保持不变；toggle 成功/失败的既有 toast 与逻辑保持不变。
3. **勿做**：不改任何调用方页面（notes/tasks/library 详情页、task-card.tsx）；不改 `app/(main)/favorites/*`；不改 `notes/[id]/page.test.tsx` 里的 mock；不改 e2e / globals.css；不新增依赖；不做组件级渲染测试（只测纯函数）。

## 执行步骤（按顺序，一步做完再做下一步）
1. `git checkout master && git pull origin master`（osxkeychain 挂起就用 `git -c 'credential.helper=!gh auth git-credential' pull origin master`），确认 HEAD 为 `6c4cdcf` 或更新；`git checkout -b fix/favorite-button-check-load-honesty`。**提交时只 add 本任务业务文件与本目录 PROGRESS.md**；其它未跟踪 `docs/handoff/*` 以及别的目录里未提交的 PROGRESS.md 改动保持不动。
2. 核对背景 1–3 是否属实，结果写入 PROGRESS.md。若已修好则说明并停止。
3. 新建 `lib/favorites/favorite-check.ts` + 单测；再改 `components/favorite-button.tsx`。
4. 本地验证（仓库根目录）：
   - `corepack pnpm -C apps/web exec tsc --noEmit`
   - `corepack pnpm -C apps/web lint`
   - `corepack pnpm -C apps/web exec vitest run`（全量）
   记录退出码与 vitest 通过数（基线 **2090 passed / 2 skipped**，本任务应至少 +4）。不在本地跑 e2e。
5. 提交 → push → `gh pr create` → 等 CI 五项（verify / db-test / e2e-test / sw-e2e / collab-e2e）全绿 → `gh pr merge --squash --delete-branch` → 本地切回 master 并 pull。不 force push、不直推 master。每步追加 PROGRESS.md。CI 若失败：看日志修复后再推（普通 push），同一失败修两次仍不行就写 HANDOFF.md 退出。gh/GitHub API 偶发 EOF / HTTP 499 / tls 错误属网络抖动，间隔重试即可。合并时若本地 PROGRESS.md 未提交改动卡住切分支：先 stash 本文件再切 master / 删分支，最后 stash pop；远端分支没删掉就 `git push origin --delete <分支>` 补删。
6. **合并后不要再开只改 PROGRESS.md 的文档 PR**：合并后的最终状态写进本地 PROGRESS.md 即可（保持未提交），然后**退出进程**。

## 完成定义
- PR 已 squash 合并进 master，本地 master 已同步，进程已退出。
- 收藏按钮读取状态失败时不再显示成「未收藏」：title/aria-label 显示「收藏状态读取失败，点击重试」，点击只重试读取、不 insert/delete；真的未收藏（无行无 error）照常显示未收藏；toggle 既有行为不变。
- `resolveFavoriteCheck` + 常量 + 至少 4 个单测；未改勿做清单里的文件。
- tsc / lint / vitest 全绿；CI 五项全绿。

## 额度/限流
若额度剩约 3% 或遇限流/配额报错：写 HANDOFF.md + PROMPT.md（含已完成步骤、未完成步骤、确切文件与命令）后退出，不要硬撑。
