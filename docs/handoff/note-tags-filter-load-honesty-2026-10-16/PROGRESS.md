# 标签筛选加载失败不假装「还没有标签」— 进度

任务：标签列表加载失败时诚实展示（不显示「还没有标签」；成功过则保留旧数据；暴露 loadError + 重试）。
分支：`fix/note-tags-filter-load-honesty`（基于 master `4151012`）。

## 步骤 1：同步与建分支 ✅

- `git checkout master && git pull origin master` → Already up to date，HEAD `4151012`（#358）。
- 已建分支 `fix/note-tags-filter-load-honesty`。

## 步骤 2：路径核对（失败时 UI 是否撒谎）✅

结论：**撒谎确认，与任务描述一致。**

- `apps/web/components/tags/use-tags.ts` `useAllTags()`（L37–101）：
  - 真实后端路径 `fetch("/api/tags")`：`res.ok` 才 `setTags`；**非 ok 什么都不做**（无状态变化、无错误记录）。
  - `catch {}` 完全静默；`finally` 里 `setLoading(false)`。
  - mock 路径：`!user` 直接 `return`（静默）；mock 查询不检查 error（内存 client 正常不抛）。
  - 失败后 `tags` 维持 `[]`（首次）或上次成功值（本就不会清空，但没有错误状态、消费方无法感知失败）。
  - 返回 `{ tags, loading, refresh, setTags }`——`refresh` 已存在，可直接当重试用。
- `apps/web/components/tags/tag-filter.tsx` `TagFilter`（L74–75）：`options.length === 0` 就渲染「还没有标签」，不区分加载失败 / 加载中 / 真的没有。初始 loading 期间也会闪「还没有标签」。
- 消费方（只读核对）：
  - `apps/web/app/(main)/notes/page.tsx:116` 解构 `{ tags: allTags, refresh: refreshTags }`，L889 传 `options={allTags}` 给 `TagFilter`——主接线目标。
  - `components/layout/sidebar.tsx:126` 同 hook（`sidebarTags` / `refreshSidebarTags`），L470–471 空态「还没有标签」（`visibleSidebarTags` = `sidebarTags` 按用量 top-20 切片）——可低成本对齐空态文案。
  - 其余消费方（`library/[id]`、`notes/[id]`、`unified-view`、`reading-view`）只拿 `tags`/`refresh` 喂 TagSelector，不解构 `setTags`；`useAllTags` 返回值只增不改即可全兼容。
- 无人解构 `setTags` → hook 内维护 `lastSuccessRef` 不会与消费方本地状态分叉。

## 步骤 3：实现 ✅

- 新增 `apps/web/lib/tags/all-tags-load.ts`：`nextAllTagsAfterLoad(previous, outcome)`（成功替换+清错；失败保留 previous+记错）、`shouldShowTagsEmpty(tags, loadError, loading)`（无错+非加载+空才算真没有）、`tagsEmptyMessage(loadError)`、文案常量 `TAGS_EMPTY_MESSAGE` / `TAGS_LOAD_ERROR_MESSAGE`。
- `use-tags.ts` `useAllTags`：新增 `loadError` state + `lastSuccessRef` + 稳定的 `applyOutcome`（useCallback）；真实路径非 ok → `标签加载失败（HTTP xxx）`；catch → `标签加载失败：<message>`；mock `!user` → `标签加载失败（未登录）`；成功时更新 ref 并清错。返回值增加 `loadError`（只增不改，所有既有消费方兼容）。`useResourceTags` 未动。
- `tag-filter.tsx` `TagFilter`：新增可选 props `loadError` / `onRetry` / `loading`。Popover 内：有 `loadError` 时显示错误文案（destructive 色，role=alert）+「重试」按钮（有 onRetry 才显示）；空态用 `shouldShowTagsEmpty` 判定——仅无错且非加载且空才显示「还没有标签」；加载中且空显示「加载中…」；失败但保留有旧标签时继续展示旧列表（仍可筛选）+ 顶部错误条。
- `app/(main)/notes/page.tsx`：`useAllTags()` 解构 `loading` / `loadError`，传给 `TagFilter`（`onRetry={() => void refreshTags()}`）。
- `components/layout/sidebar.tsx`：仅对齐空态——解构 `loadError: sidebarTagsLoadError`，空态文案走 `tagsEmptyMessage()`（失败时红色「标签加载失败」，否则「还没有标签」），未做其他重构。

## 步骤 4：单测 ✅

`apps/web/lib/tags/all-tags-load.test.ts`：9 个用例全过——成功替换、失败保留旧 tags、从未成功过的失败标记 failed、`shouldShowTagsEmpty` 四分支（含有 loadError 不显示空态）、`tagsEmptyMessage` 两种文案且失败文案不含「还没有标签」。单独跑：1 file / 9 tests passed。

## 步骤 5：本地验证 ✅

- `corepack pnpm -C apps/web exec tsc --noEmit` → exit 0
- `corepack pnpm -C apps/web lint` → exit 0（No ESLint warnings or errors）
- `corepack pnpm -C apps/web exec vitest run` → exit 0（236 files / 1785 tests passed，notifications 测试的 jsdom `window.focus` 报错为既有噪音）

## 步骤 6：提交 / PR ✅（任务完成）

- 分支提交 `9c392b6`，push 后开 PR **#359**。
- CI 五项全绿：verify 3m22s / db-test 1m34s / e2e-test 8m43s / sw-e2e 4m13s / collab-e2e 11m6s。
- `gh pr merge 359 --squash --delete-branch` → master `8bdcdea`，本地 master 已同步，特性分支已删。
- 任务完成，无剩余事项。跨 tab 并发新建的 DB 约束按任务说明本轮不做。


