# 笔记列表置顶/收藏诚实提示 — 进度

任务：收藏加载失败不清空星星；置顶/收藏写失败如实提示且 UI 与服务器一致。

## 状态

- 基线：master `2a7960c`（#353 已合并）
- 分支：`fix/notes-favorite-pin-honesty`（基于 2a7960c）
- 规划：五狗；执行：ZCode

## 步骤 1 完成（2026-10-16）

master 已拉齐，HEAD = 2a7960c；分支 `fix/notes-favorite-pin-honesty` 已建。

## 步骤 2 完成：失败时 UI 是否撒谎 — 审计结论

1. **`loadFavorites`（page.tsx:155-169）— 撒谎，确认**。select 的 `error` 被丢弃，`data || []` 在查询失败时产出空 Set 并 `setFavoritedIds`，全部星星清空成「全员未收藏」，且无任何提示。`ids.length===0` 分支置空是合法语义（无笔记）。
2. **`togglePin`（page.tsx:481-488）— 如实，无需改**。乐观更新 + 失败反向 `applyPinned` 回滚 + destructive toast「置顶失败/取消置顶失败」。离线/网络错误下 supabase update 以 `error` 返回（不 throw），同样命中回滚分支，覆盖完整。
3. **`toggleFavoriteById`（page.tsx:694-718）— 状态不撒谎，提示含糊**。写失败 `throw`，不改 `favoritedIds`（状态诚实）；但 throw 一路传到 note-card 的 catch，弹的是含糊的「操作失败」，不区分「收藏失败/取消收藏失败」，也不带错误信息。
4. **`note-card.tsx` 回退路径 — 两处撒谎/含糊**：
   - 写路径（handleToggleFavorite fallback 分支）：成功才 `setIsFavorited`，状态诚实；但 catch 同样弹含糊「操作失败」，且 `throw error`（PostgrestError 非 Error 实例）导致 description 拿不到 message。
   - 读路径（checkFavorite，note-card.tsx:135-149）：`maybeSingle` 的 error 被忽略，失败时 `data=null` → `setIsFavorited(false)`，单卡回退加载失败伪装成未收藏。
5. NoteCard 目前仅在 notes/page.tsx 使用且三处渲染都在 `NoteFavoritesContext.Provider` 内；回退路径是设计兜底，仍一并修。

## 修复方案（步骤 3）

- ~~`page-utils.ts` 抽纯函数~~ → 实际落在 **`apps/web/lib/notes/favorites-state.ts`**（组件层无 `@/app` 导入先例，放中立位置；`lib/notes/` 每 helper 配 `.test.ts` 是既有模式）：`favoriteIdsAfterLoad`（查询失败返回旧 Set 副本）、`favoriteIdsAfterToggle`（写失败返回 null 表示保持现状）、`favoriteToggleFailureTitle`（区分「收藏失败/取消收藏失败」）。
- page.tsx：`loadFavorites` 接线 + 在线时失败 toast「收藏状态加载失败」（离线沿用顶栏角标约定不另弹）；`toggleFavoriteById` 用 updater 形式接 `favoriteIdsAfterToggle`。
- note-card.tsx：`checkFavorite` 失败保持现状；catch 用 `favoriteToggleFailureTitle(isFavorited)` + error message；fallback `throw new Error(error.message)` 归一化（PostgrestError 非 Error 实例）。
- 不动：togglePin（已如实）、batchTogglePin、拖组、自动归组、多选删除、并发新建。

## 步骤 3–5 完成（2026-10-16）

- 改动文件：`lib/notes/favorites-state.ts`（新）、`lib/notes/favorites-state.test.ts`（新，7 用例）、`app/(main)/notes/page.tsx`、`components/notes/note-card.tsx`；`page-utils.ts` 还原未动。
- 验证（退出码）：`tsc --noEmit` 0；`next lint` 0（No ESLint warnings or errors）；`vitest run` 0（232 文件 / 1759 用例通过，2 skip 为既有；jsdom `window.focus` 报错为 notifications 测试既有噪音）。

## 下一步

~~步骤 6：提交、push、PR、CI、squash 合并、同步 master。~~ 已完成。

## 步骤 6 完成 — 任务收官（2026-10-16）

- 提交 `fe3119e`（只含 4 个代码/测试文件，docs/handoff 保持未跟踪）→ PR **#354**。
- CI 五项全绿：verify 3m19s / db-test 1m44s / sw-e2e 4m8s / e2e-test 8m42s / collab-e2e 11m31s。
- `gh pr merge --squash --delete-branch` 合并，master 新 HEAD **`b6c6b3c`**；本地 master 已拉齐，特性分支本地/远程均已删除（fetch --prune 确认）。

## 结论

任务全部完成，无剩余事项。撒谎点（loadFavorites 空集覆盖、checkFavorite 失败置 false、含糊「操作失败」toast）已全部收口；togglePin 核对为如实、未改。
