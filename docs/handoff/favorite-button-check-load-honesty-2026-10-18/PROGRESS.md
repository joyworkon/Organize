# PROGRESS

- 2026-10-18 约 23:05 Asia/Taipei（11:05 EDT）：规划方（五狗）写好 TASK.md / PROMPT.md，派给 ZCode（GLM-5.3）。基线 master `6c4cdcf`（#411 task-note-checklist-load-honesty 已合并）。本任务：收藏按钮读取收藏状态失败不再伪装成「未收藏」。
- 同日约 23:06：`git pull origin master` 已是最新（HEAD `6c4cdcf`），建分支 `fix/favorite-button-check-load-honesty`。
- 同日约 23:07：背景核实 1–3 属实——① `favorite-button.tsx` 的 `checkFavorite` 只解构 `{ data }`，查询失败时 `setIsFavorited(!!data)` 显示成未收藏且可点；② 所有调用方（notes/tasks/library 详情页 ×2、task-card，另有规划未列的 `reading-card.tsx`）均不传 `initialFavorited`，全走查询路径；③ `maybeSingle()` 无行时 `{ data: null, error: null }` 为真未收藏，仅 `error` 非空算失败。
- 同日约 23:09：新建 `lib/favorites/favorite-check.ts`（`FAVORITE_CHECK_ERROR_TITLE` 常量 + `resolveFavoriteCheck` 纯函数）与 `favorite-check.test.ts`（4 用例）；改 `components/favorite-button.tsx`：`checkFailed` state + `loadFavorite` useCallback（mountedRef 卸载保护），失败不改 `isFavorited`、title/aria-label 显示错误文字、点击只重试读取不 insert/delete、重试仍失败 toast destructive。
- 同日约 23:10：本地验证全绿——tsc exit 0；lint 无警告；vitest **2094 passed / 2 skipped**（基线 2090 +4）。
- 同日约 23:11：提交 `eb909f7`（4 文件：组件 + 纯函数 + 测试 + 本 PROGRESS.md），push 后开 PR **#412**，等 CI 五项（verify / db-test / e2e-test / sw-e2e / collab-e2e）。
- 同日约 23:30：CI 五项全绿（verify 3m21s / db-test 1m39s / e2e-test 8m54s / sw-e2e 3m24s / collab-e2e 11m38s）。`gh pr merge --squash --delete-branch` 远端合并成功，但本地未提交的 PROGRESS.md 改动卡住切分支——按预案 stash → 切 master pull 到 **`d13ac15`**（fix(favorites): surface favorite check load failures on button (#412)）→ 删本地分支 → stash pop。gh 未删掉远端分支，补 `git push origin --delete` 后确认已删。
- **任务完成**：PR #412 已 squash 合并进 master（`d13ac15`），本地 master 已同步，特性分支本地/远端均已删除。合并后的最终状态只写本本地 PROGRESS.md（保持未提交），不再开文档 PR。
