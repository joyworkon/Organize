# PROGRESS — 反链面板加载失败不假装「没有反链」

任务：笔记页底部 Backlinks 面板在反链列表加载失败时，不得表现为「没有反链」；保留旧数据、暴露错误与重试。

## 步骤 1：同步基线 ✅

- `git checkout master && git pull origin master` → HEAD `7466de1`（与任务基线一致）。
- 已建分支 `fix/note-backlinks-load-honesty`。

## 步骤 2：真实路径核对 ✅（失败时 UI 是否撒谎）

核对 `apps/web/components/notes/backlinks.tsx`（基线 7466de1）：

1. **第 47 行**：`fetchAllNoteBacklinks(supabase, noteId).catch(() => null)` —— helper 内部已做 v2→v1 回退（`lib/notes/backlinks.ts` 的 `fetchAllNoteBacklinks`：v2 失败 console.warn 后回退 v1，v1 也失败则 **throw**）。`.catch(() => null)` 把「两代 RPC 都失败」吞成 null，UI 层无任何失败信号。
2. **第 64–68 行**：`if (backlinkResult)` 只在成功时 `setBacklinkNotes` / `setBacklinksTruncated`；为 null 时既不更新列表也不置错——**静默跳过**。
3. **第 113–115 行**：`if (!loading && !hasReading && !hasUnavailableReading && !hasBacklinks && linkedTasks.length === 0) return null;` —— 失败后 `backlinkNotes` 维持初值 `[]`，若关联阅读/高亮任务也为空，整块面板消失。**加载失败被谎报为「本笔记没有任何反链/关联」**（撒谎确认）。
4. 附带问题：`noteId` 切换时 effect 会重跑，但 `backlinkNotes` / truncated 不重置——加载期间会短暂显示上一篇笔记的反链；若新笔记加载失败且此前有旧数据，旧笔记的反链会被当成新笔记的保留下来（串笔记）。
5. 关联阅读（`readingResult.error` 静默跳过）与高亮任务（`referenceResult.error` 静默跳过）同样有静默问题，但按任务边界**本轮不改**，只修反链列表主路径。

既有模式参考：#360 的 `lib/notes/note-history-load.ts`（`nextVersionsAfterLoad` + `shouldShowHistoryEmpty` 纯函数 + 组件接线 `lastSuccessRef` + `loadError` state），本卡同构实现。

## 步骤 3：实现 ✅

- 新增 `apps/web/lib/notes/backlinks-load.ts`：`nextBacklinksAfterLoad(previous, outcome)`（成功替换清错；失败有 previous 保留同引用；失败无 previous 落空 + failed）、`shouldHideBacklinksPanel({...})`（有 `loadError` 时一律不隐藏；仅无错、非 loading、四类内容皆空才隐藏）、`BACKLINKS_LOAD_ERROR_MESSAGE = "反向链接加载失败"`。
- 改 `apps/web/components/notes/backlinks.tsx`：
  - 去掉 `.catch(() => null)`，改为 `.then(rows => ({ok:true, rows}), () => ({ok:false}))` 显式 outcome 交给 `nextBacklinksAfterLoad`；
  - 新增 `loadError` state、`lastSuccessRef`、`retryCount`（重试按钮递增触发 effect 重载，保留 active 清理语义）；
  - 失败时错误条 `role="alert"` + 「重试」按钮；保留有旧反链时附注「下方为上次成功加载的反向链接」；
  - 新增 noteId 切换重置 effect：清 `lastSuccessRef` / `backlinkNotes` / `truncated` / `loadError`，避免串笔记；
  - early return 改走 `shouldHideBacklinksPanel`；
  - 未动：`fetchAllNoteBacklinks` 回退策略、关联阅读失效文案、高亮任务展示、RPC/DB。

## 步骤 4：单测 ✅

- 新增 `apps/web/lib/notes/backlinks-load.test.ts`：成功替换、成功空列表、失败保留旧 backlinks（同引用）、从未成功过的失败、失败后再成功恢复；`shouldHideBacklinksPanel` 的真全空隐藏 / 有错不隐藏 / loading 不隐藏 / 各类内容存在不隐藏。
- 既有 `lib/notes/backlinks.test.ts` 未改。

## 步骤 5：本地验证 ✅

- `corepack pnpm -C apps/web exec tsc --noEmit` → exit 0
- `corepack pnpm -C apps/web lint` → exit 0
- `corepack pnpm -C apps/web exec vitest run` → exit 0（全量通过，含新测试文件；既有 backlinks.test.ts 不受影响）

## 步骤 6：提交 / PR / 合并 ✅

- 分支 `fix/note-backlinks-load-honesty`，提交 `0414fd9 fix(notes): keep backlinks panel honest when backlinks fail to load`。
- 只 add 了 `apps/web/lib/notes/backlinks-load.ts`、`apps/web/lib/notes/backlinks-load.test.ts`、`apps/web/components/notes/backlinks.tsx`（`docs/handoff/*` 保持未跟踪）。
- PR #361 https://github.com/joyworkon/Organize/pull/361
- CI 全绿：verify ✅ db-test ✅ e2e-test ✅ sw-e2e ✅ collab-e2e ✅
- `gh pr merge --squash --delete-branch` 合并 → master `44951c7`；本地/远程特性分支均已删除，master 已同步。

## 最终状态

- 任务完成，无剩余事项。关联阅读 / 高亮任务自身的静默失败未在本轮范围内（任务明确留待后续）。

