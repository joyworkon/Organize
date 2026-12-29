# 任务：资料库「稍后读」列表加载失败被伪装成「还没有保存的内容」（规划：五狗；执行：ZCode）

仓库 /Users/k/Documents/ZCode/Organize，基线 master `8081b66`（#386 已合并）。只做下面这件事，不要扩大范围。

## 背景
`docs/design/migration-plan.md` 测试矩阵「data & network」：失败可重试、不假装成功、状态配文字。#381–#386 已修完笔记列表 / 收藏夹 / 标签列表 / 标签详情 / 倒数日 / 构思画布列表的同类问题。规划方核查发现**资料库稍后读视图** `apps/web/components/library/reading-view.tsx` 仍不诚实：

1. `fetchItems`（约 247–252 行）：`const { data, count, error } = await query;` 后若 `error`，只 `setLoading(false)` / `setLoadingMore(false)` 然后 `return`，**不设任何 loadError**。首屏 `items` 初值是 `[]`，失败后 `loading` 变 false → 落到约 671–680 行的 EmptyState「还没有保存的内容」（或有筛选时「没有找到匹配的内容」），把加载失败伪装成空库。
2. 标签筛选前置查询（约 208–222 行）：`item_tags` 的 `const { data: tagRows } = await supabase...` **不检查 error**。查询失败时 `tagRows` 多为 `null`，被 `!tagRows || tagRows.length === 0` 当成「该标签下没有条目」，`setItems([])`，同样显示「没有找到匹配的内容」。
3. 已有列表时再刷新：`error` 分支虽未改 `items`（碰巧保留了上次快照），但没有任何错误条 / 重试 / toast，用户不知道刷新失败。
4. 失败时没有 destructive toast，也没有离线门控（参考 canvas/countdown：在线才 toast，离线由顶栏角标表达；`isOnline()` 来自 `@/lib/offline/network`）。

同页「速记」tab `memos-view.tsx` 已按 F03 诚实处理（`loadError` + 首屏错误 EmptyState + 有旧列表时行内提示 + 重试）。稍后读应对齐该模式，并抽出可单测的纯函数（与 #386 `lib/canvas/list-load.ts` 同构）。

## 目标
1. **纯函数（便于单测）**：新建 `apps/web/lib/reading/list-load.ts`，导出例如
   - 常量 `READING_LIST_LOAD_ERROR_MESSAGE = "稍后读列表加载失败"`（或等价中文，与 UI 一致即可）；
   - `nextReadingItemsAfterLoad({ previous, data, error }: { previous: ReadingItem[]; data: ReadingItem[] | null; error: { message?: string } | null }): { items: ReadingItem[]; loadError: string | null }`：
     - 有 `error`（或 `data === null` 且视为失败）→ `items: previous`，`loadError` 为有意义文案（优先 `error.message` trim 后非空，否则用常量）；
     - 成功 → `items: data ?? []`，`loadError: null`。
   - 可选（推荐，便于标签筛分支单测）：`nextReadingItemsAfterTagScope({ previous, tagRows, tagError })`：`tagError` 存在 → 保留 previous + loadError；无 error 且 `tagRows` 空 → 成功空列表（真的没匹配）；有 id 列表则返回 scopedIds 供后续查询（或仅导出「标签查询失败 / 空 / 有 ids」判别，页面继续自己查 reading_items）。
   同目录新建 `list-load.test.ts`，至少覆盖：成功替换并清错；失败保留非空 previous；首屏失败 previous=[] 时 items 仍为 [] 且有 loadError；成功空数组 → `[]` 且 loadError null；标签查询失败不把 previous 清空。
2. **组件改动**（`apps/web/components/library/reading-view.tsx`）：
   - 新增 `loadError: string | null` state（或 boolean + 固定文案，优先 string 以对齐 canvas/countdown）。
   - `fetchItems`：
     - `item_tags` 查询必须读 `error`；失败时用纯函数/分支设 loadError、保留 previous items、在线则 destructive toast，**不要** `setItems([])`。
     - `reading_items` 查询失败：用纯函数更新 items/loadError；在线 toast；append 失败可额外 toast「加载更多失败」（对齐 memos），不要静默。
     - 成功：清 loadError，按现有逻辑 setItems / setTotal / setHasMore。
   - 渲染（对齐 memos-view / canvas page）：
     - `loading && items.length === 0 && !loadError` → 现有骨架屏；
     - `loadError && items.length === 0` → 错误 EmptyState（标题用失败文案，不要「还没有保存的内容」）+ outline 重试（清 loadError 后 `fetchItems(false)`）；
     - `items.length === 0 && !loadError` → 维持现有空态「还没有保存的内容」/「没有找到匹配的内容」；
     - `items.length > 0 && loadError` → 继续显示列表，上方 `role="alert"` 行内提示 + outline/sm 重试（可参考 memos「刷新失败，当前显示的是上次内容」或 countdown/canvas 同款）。
3. **勿做**：不改 `library/page.tsx` 其它 tab（memos/files/collections/unified 已各自处理）、不改阅读详情 `library/[id]`、不改 `collect.ts` / API / DB / mock shim、不改排序/多选/批量/置顶逻辑、不改 `globals.css`、不借机重构 VirtualList。标签筛选「真的没有匹配」的空态文案保持不变。

## 执行步骤（按顺序，一步做完再做下一步）
1. `git checkout master && git pull origin master`（osxkeychain 挂起就用 `git -c 'credential.helper=!gh auth git-credential' pull origin master`），确认 HEAD 为 `8081b66` 或更新；`git checkout -b fix/reading-list-load-honesty`。
2. 读 `apps/web/components/library/reading-view.tsx` 的 `fetchItems` 与空态渲染、参考 `memos-view.tsx` 的 loadError UI 与 `lib/canvas/list-load.ts`，逐条核对背景 1–4 是否属实，写进 PROGRESS.md。并 `rg -n "还没有保存的内容|没有找到匹配的内容" apps/web` 确认测试/e2e 依赖（成功空列表行为不变则不受影响）。若与描述不符（例如已被修过），停下写 PROGRESS.md + HANDOFF.md 退出，交给规划方。
3. 按「目标 1–2」做最小修改。
4. 测试（不新装依赖，vitest）：新用例全过；全量 `vitest run` 保持通过（基线 **1948 passed / 2 skipped**，只能多不能少，不能有失败）。
5. 本地验证并把命令与退出码写进 PROGRESS.md（仓库根目录跑）：
   - `corepack pnpm -C apps/web exec tsc --noEmit`
   - `corepack pnpm -C apps/web lint`
   - `corepack pnpm -C apps/web exec vitest run`（记录 passed/skipped）
   - **不要在本地跑 e2e**（会占用 3000 端口上的服务）。
6. 提交 → push → `gh pr create` → 等 CI 五项（verify / db-test / e2e-test / sw-e2e / collab-e2e）全绿 → `gh pr merge --squash --delete-branch`。不 force push、不直推 master。每步追加 PROGRESS.md。CI 失败先看日志判断是否与本改动有关；无关的已知 flake 可 `gh run rerun --failed` 一次。
7. 遇额度/限流/配额报错或额度剩约 3%：写 HANDOFF.md + PROMPT.md 后退出，不要硬撑。

## 完成定义
- PR 已 squash 合并进 master，本地 master 已 pull。
- 稍后读列表请求失败不再显示「还没有保存的内容」/假「没有找到匹配的内容」，有错误提示 + 重试；已有列表在刷新失败时保留；标签查询失败不伪装成筛选空；离线不弹 destructive toast。
- 纯函数单测覆盖上述分支；tsc/lint/vitest 全绿；CI 五项全绿。
