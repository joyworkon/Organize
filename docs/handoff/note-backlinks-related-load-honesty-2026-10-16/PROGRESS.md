# PROGRESS — 反链面板「关联阅读 / 高亮关联任务」加载失败不谎报

执行：ZCode。基线 master `44951c7`（#361）。分支 `fix/note-backlinks-related-load-honesty`。

## 步骤 1 ✅ 同步 + 建分支
- `git checkout master && git pull origin master` → Already up to date，HEAD = `44951c7`。
- `git checkout -b fix/note-backlinks-related-load-honesty` 完成。
- 工作区仅有 `docs/handoff/*` 未跟踪目录，无代码改动。

## 步骤 2 ✅ 核对现状（`apps/web/components/notes/backlinks.tsx` @44951c7）

四点逐条核对，**全部属实**：

1. **reading `.single()` 出错被谎报为「已失效」——属实。**
   `backlinks.tsx:101-103` 只在 `!readingResult.error && readingResult.data` 时 `setReadingItem`；任何 error（网络 / 5xx / RLS 拒绝）都让 `readingItem` 停留在 `null`。
   `backlinks.tsx:142` `hasUnavailableReading = !!readingItemId && !readingItem` 为真 → `backlinks.tsx:197-209` 渲染「来源阅读引用已失效」（或当 `highlightReferences[0]?.reading_state === "deleted"` 时「来源阅读已移入垃圾箱」）。
   完全没有区分 PostgREST `PGRST116`（真 0 行）与其它错误。
   补充：mock client 的 `.single()` 在 0 行时返回 `{ data: null, error: null }`（`lib/supabase/mock-client.ts:248-250`，不带 PGRST116），所以「data 为 null 且无 error → missing」这条规则是 mock 模式下保持原有「已失效」行为所必需的。

2. **`get_highlight_reference_states` RPC 出错静默跳过——属实。**
   `backlinks.tsx:104-106` 只在 `!referenceResult.error && referenceResult.data` 时 `setHighlightReferences`。首次加载失败 → `highlightReferences` 维持 `[]` → `linkedTasks` 为空 → 「高亮关联任务」区块（`:211`）不渲染，谎报为「没有关联任务」。重试失败且之前成功过 → 沿用旧数据，无任何提示。

3. **`note-reading:${noteId}` 项重复堆积——属实。**
   `backlinks.tsx:107-128` 用 `setHighlightReferences((current) => [新项, ...current])` 前插。
   - `referenceResult` 成功时：`:105` 的整体替换在同一批次先执行，`current` 是 RPC 新数据（`highlight_id` 来自 `highlights` 表，永不含 `note-reading:` 前缀）→ 不重复。
   - `referenceResult` **失败**时：`:105` 被跳过，`current` 是上一轮 state，其中已含上一轮前插的 `note-reading:${noteId}` → 每次重试 / 重载再堆一个，无上限。
   当前 UI 只读 `[0]` 决定「垃圾箱 / 已失效」文案，堆积暂不影响显示，但数据已错。

4. **切 noteId 的重置 effect 不清 `readingItem` / `highlightReferences`——属实。**
   `backlinks.tsx:41-46` 只重置 `lastSuccessRef`、`backlinkNotes`、`backlinksTruncated`、`loadError`；依赖仅 `[noteId]`，`readingItemId` 变化也不触发。
   挂载点 `app/(main)/notes/[id]/page.tsx:1755` `<Backlinks noteId={noteId} readingItemId={readingItemId} />` **无 `key`**，组件实例跨笔记复用（App Router 同一动态段换参不 remount）。
   后果：切笔记后在新一轮 load 完成前，`hasReading` 用旧 item 为真 → 旧「关联阅读」链接短暂出现在新笔记；若新一轮 load 失败，旧 item / 旧高亮任务**永久**留在新笔记上。

### 其它核对事实（影响实现）
- `lib/notes/backlinks-load.ts`（#361）：导出 `BacklinksLoadOutcome` / `BacklinksLoadPlan` / `BACKLINKS_LOAD_ERROR_MESSAGE` / `BacklinksPanelVisibility` / `nextBacklinksAfterLoad` / `shouldHideBacklinksPanel`。本轮只给 `BacklinksPanelVisibility` 加**可选**字段 `relatedLoadError?: string | null`，`shouldHideBacklinksPanel` 增加 `(state.relatedLoadError ?? null) === null` 条件；未传该字段时行为与原来逐位一致。
- `createClient()` 返回 `ReturnType<typeof createBrowserClient>`（无 Database 泛型），`supabase.rpc()` 的 `data` 为 `any`；纯函数内需自行定型。
- `get_linked_content_states`（`supabase/migrations/042:271-327`）返回单行 table：`reading_item_id / reading_title / reading_state / note_id / note_title / note_state / task_id / task_title / task_state`，`reading_state` 在 `p_reading_item_id` 非空时为 `'missing' | 'deleted' | 'active'`。
- 两个 RPC 在 mock client 均有实现（`mock-client.ts:843-844`），mock 模式不会常驻报错。
- `lib/notes/backlinks.test.ts` 只测 `fetchAllNoteBacklinks*`，不涉及组件；`backlinks-load.test.ts` 测 #361 纯函数，本轮不改其既有用例。

## 步骤 3 ⏳ 实现（进行中）
下一步：新建 `apps/web/lib/notes/backlinks-related-load.ts`（纯函数），再接线组件。

## 步骤 3 ✅ 实现
- 新建 `apps/web/lib/notes/backlinks-related-load.ts`：
  - `classifyReadingResult<T>({ readingItemId, data, error })` → `none | ok(item) | missing | failed`；`missing` = `error.code === "PGRST116"` 或 data 为 null/undefined 且无 error（兼容 mock client）。
  - `mergeHighlightReferences({ previous, referenceResult, readingState, noteId, readingItemId, readingLoaded })` → `{ rows, failed }`；两条路径都先剔除旧 `note-reading:${noteId}` 合成行再按原条件前插，保证同 id 只一份；`failed = !referenceResult.ok || !readingState.ok`。
  - `noteReadingReferenceId(noteId)`、`RELATED_LOAD_ERROR_MESSAGE = "关联阅读 / 高亮任务加载失败"`、`RelatedLoadOutcome<T>`、`LinkedContentStateRow`。
- `apps/web/lib/notes/backlinks-load.ts`（#361）仅加可选字段 `BacklinksPanelVisibility.relatedLoadError?: string | null`，`shouldHideBacklinksPanel` 增加 `(state.relatedLoadError ?? null) === null`；未传时逐位等价于原行为。`nextBacklinksAfterLoad` 未动。
- `apps/web/components/notes/backlinks.tsx`：
  - 新 state `readingMissing`、`relatedLoadError`；新 ref `highlightRef`（effect 闭包里的 `highlightReferences` 在切笔记重置后仍是旧值，previous 必须读 ref，与 #361 `lastSuccessRef` 同理）。
  - 新增独立重置 effect `[noteId, readingItemId]`：清 `highlightRef` / `readingItem` / `readingMissing` / `highlightReferences` / `relatedLoadError`。原 `[noteId]` 反链重置 effect 原样保留，未把 readingItemId 加进去（避免换来源阅读时无谓清空反链列表）。
  - `loadData`：开头 `setRelatedLoadError(null)`；reading `ok` → 设 item、清 missing；`missing` → 清 item、设 missing；`none` → 都清；**`failed` 不动两者**（保留上次所知）。高亮用 `mergeHighlightReferences(previous = highlightRef.current)`，同步写回 ref 与 state。`relatedLoadError = reading.kind === "failed" || highlightPlan.failed ? MESSAGE : null`。
  - `hasUnavailableReading = !!readingItemId && readingMissing`（不再是 `!readingItem`）。
  - `shouldHideBacklinksPanel` 传入 `relatedLoadError`。
  - 新增 `role="alert"` 红色错误条（spinner 之后、关联阅读块之前），文案 `relatedLoadError` + 有旧内容时追加「，下方为上次成功加载的关联内容」，「重试」按钮复用同一个 `retryCount`。
  - 其它（反链列表 / #361 错误条文案 / RPC / SQL / 其它面板）未动。

## 步骤 4 ✅ 单测
- 新建 `apps/web/lib/notes/backlinks-related-load.test.ts`（25 用例）：reading 四分类（含 mock 空数据形态、无 code 错误、有 error 优先于 data）；highlight 成功替换 / 成功不带入旧合成行 / 失败保留 previous / **连续失败三次长度不变** / 首次失败空且 failed / readingState 失败计入 failed 且剔除旧合成行 / 双失败 / 无 readingItemId 不合成 / readingState 无行或 null 不合成不算失败 / reading_state null 兜底 missing；`shouldHideBacklinksPanel` relatedLoadError 非空为假、未传 / null / undefined 行为不变、与 loadError 互不影响。
- `corepack pnpm exec vitest run lib/notes/backlinks-related-load.test.ts lib/notes/backlinks-load.test.ts lib/notes/backlinks.test.ts` → 3 files / 40 tests passed，exit 0。

## 步骤 5 ⏳ 完整验证（进行中）
- `corepack pnpm -C apps/web exec tsc --noEmit` → exit 0，无输出。
- `corepack pnpm -C apps/web lint` → exit 0，`✔ No ESLint warnings or errors`。
- `corepack pnpm -C apps/web exec vitest run` → exit 0，Test Files 239 passed | 1 skipped (240)，Tests 1826 passed | 2 skipped (1828)（skip 为既有 gated 真实后端用例，与本次改动无关）。

## 步骤 5 ✅ 完整验证通过

## 步骤 6 ⏳ 提交 / PR（进行中）
- 提交 `67026fb` `fix(notes): keep related reading and task links honest when they fail to load`（只 add 4 个代码/测试文件，docs/handoff 未跟踪）。
- 已 push `origin/fix/note-backlinks-related-load-honesty`。
- PR：https://github.com/joyworkon/Organize/pull/362 — 等 CI。
- CI 第一轮（run 38999080573）：verify / db-test / sw-e2e / collab-e2e 四项 pass；`e2e-test` fail。
  - 失败用例：`e2e/dashboard-workflows.spec.ts:62`「回顾日期输入遵循手机触控和桌面密度，最窄屏幕不溢出」，在 `width=768`（md 断点）那一轮 `document.documentElement.scrollWidth` 804 > 768，原跑与 retry #1 同值。
  - 判定与改动无关：工作台页面不引用 `Backlinks`（挂载点仅 `notes/[id]/page.tsx`，`grep` 确认 dashboard 无 backlinks 引用）；本分支 = master `44951c7` + 单提交，仅动 `components/notes/backlinks.tsx` 与 `lib/notes/*`；master `44951c7` 的 CI（run 38997003131，含 e2e-test）当天 02:58Z 全绿。用例在 `setViewportSize` 后立即读 `scrollWidth` 不等布局稳定，是断点切换时序 flake。
  - 处置：`gh run rerun 38999080573 --failed` 只重跑 e2e-test（按任务书「与改动无关的基础设施失败可重跑该 job」）。等待中。
- 重跑结果：e2e-test pass（8m43s）。五项全绿：verify / db-test / sw-e2e / collab-e2e / e2e-test。
- `gh pr merge 362 --squash --delete-branch` → exit 0。master 新 HEAD `ec350a7` `fix(notes): keep related reading and task links honest when they fail to load (#362)`。
- 本地 `git checkout master && git pull origin master` 已同步到 `ec350a7`；`git fetch --prune` 后本地与远程特性分支均已删除；工作区仅剩 `docs/handoff/*` 未跟踪目录。

## 步骤 6 ✅ 已合并

## 任务完成
- 剩余事项：无。本任务范围内四个问题全部修复并合并。
- 未在范围内 / 可留后续观察：`e2e/dashboard-workflows.spec.ts:62` 在 768px 断点读 `scrollWidth` 不等布局稳定，存在时序 flake（本次重跑即过）；与本任务无关，若再次出现可考虑给该用例加布局稳定等待。
