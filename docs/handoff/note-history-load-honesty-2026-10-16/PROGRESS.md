# 进度：版本历史列表加载失败不假装「还没有历史版本」

## 步骤 1：同步与建分支 ✅

- `git checkout master && git pull origin master` → HEAD `8bdcdea`（#359），与基线一致。
- 分支：`fix/note-history-load-honesty`。

## 步骤 2：真实路径核对（失败时 UI 是否撒谎）✅

### `apps/web/components/notes/note-history-panel.tsx`

- `loadVersions`（第 78–91 行）：`supabase.from("note_versions").select(...)` 拿到 `error` 时
  **静默**——`if (!error) setVersions(...)` 无 else，不 toast、不置错。
  `finally` 里 `setLoading(false)`。若此前 `versions` 是 `[]`，加载结束后走到第 155 行空态：
  「还没有历史版本；编辑内容后会自动生成快照」→ **失败被谎报为「无版本」**。
  若此前已有旧 versions，失败时会静默保留旧列表（碰巧不撒谎，但用户不知道刷新失败了）。
- `useEffect`（第 93–95 行）：`[open, loadVersions]`，`loadVersions` 依赖 `[noteId, supabase]`。
  open 变 true / noteId 变化都会重载，但**没有清 error**（当前无 error state），
  也没有在切 noteId 时重置 versions——请求在途期间会短暂显示上一笔记的版本列表。
- `saveNamedVersion`（第 97–116 行）：失败已有 toast「保存版本失败」，成功后 `loadVersions()` 刷新。不改。
- 父级的 `selectPreviewVersion` / `restorePreviewVersion` / `NoteHistoryPreview`：均不在本组件，不改。

### 父级接线（只读核对）

- `apps/web/app/(main)/notes/[id]/page.tsx:1807` 是 `NoteHistoryPanel` 唯一使用处
  （另 `page.test.tsx` 引用类型）。props：`noteId` / `open={historyOpen}` / `activeVersionId` /
  `onClose` / `onSelect`。
- 页面级 `<NoteEditorContent key={`${noteId}:${accountGeneration}`}>`（第 134 行）：切 noteId 时
  整个子树重挂载，panel state 自然清零——所以「上一笔记 versions 留在新笔记」当前实际不会发生，
  但 panel 内部仍按 noteId 自洽重置（防御未来复用），不依赖父级 key 行为。
- 本轮只改 panel 内部 + 新增纯函数，**父级 props 不动**。

### 参照（已合的同类诚实修复）

- #356 `lib/notes/groups.ts` 的 `nextGroupsStateAfterLoad`（成功替换 / 失败保留旧值 /
  从未成功→空+failed）与 `shouldShowGroupsLoadError`；错误条样式参照
  `sidebar.tsx` 的 `<p className="px-1.5 text-[11px] text-destructive" role="alert">` + 重试按钮。

**结论：失败时 UI 确实撒谎（空态文案 + 无重试 + 无错误提示），需要修。**

## 步骤 3：实现 ✅

- 新增 `apps/web/lib/notes/note-history-load.ts`（与 #356 groups.ts 模式同构）：
  - `nextVersionsAfterLoad(previous, outcome)`：成功→替换+清错；失败有 previous→保留同引用+failed；
    失败无 previous→空数组+failed。`HISTORY_LOAD_ERROR_MESSAGE = "版本历史加载失败"`。
  - `shouldShowHistoryEmpty(versions, loadError, loading)`：仅 `!loading && loadError===null && 空`。
- `apps/web/components/notes/note-history-panel.tsx`：
  - 新增 `loadError` state + `lastSuccessRef`；`loadVersions` 的 error 与抛错统一走
    `nextVersionsAfterLoad`，失败绝不清空已有 versions；成功后 `lastSuccessRef` 更新。
  - 渲染：加载中且空→「加载中…」；`shouldShowHistoryEmpty` →原空态；否则（含 loadError）
    显示错误条（`role="alert"`、destructive 色、「重试」按钮 disabled={loading}，
    有旧版本时附「下方为上次成功加载的版本」）+ 版本列表。
  - noteId 变化 effect：重置 versions/lastSuccess/loadError（父级 key 重挂已保证，panel 自洽防御）；
    open 变 true effect：清 loadError 后重载。
  - 未动：`selectPreviewVersion` / `restorePreviewVersion` / `NoteHistoryPreview` /
    命名版本 RPC 路径 / 冲突对话框 / 父级 props。
- 样式复用页面既有错误条模式（tailwind utility + destructive token），未动 globals.css。

## 步骤 4：单测 ✅

`apps/web/lib/notes/note-history-load.test.ts`（9 条）：
成功替换、成功空列表、失败保留旧 versions（同引用断言）、从未成功失败→空+failed、
失败后再成功清错；空态判定：正常空态为真 / 有 loadError 为假 / loading 中为假 / 有数据为假。

## 步骤 5：本地验证 ✅

- `corepack pnpm -C apps/web exec tsc --noEmit` → exit 0
- `corepack pnpm -C apps/web lint` → exit 0（No ESLint warnings or errors）
- `corepack pnpm -C apps/web exec vitest run` → exit 0；Test Files 237 passed | 1 skipped，
  Tests 1794 passed | 2 skipped（jsdom window.focus 报错为 notifications-click 既有噪音）。
  新文件单跑：1 file / 9 tests passed。

## 步骤 6：提交 / PR / 合并 ✅（全部完成）

- 提交 `f710012` `fix(notes): keep history panel honest when versions fail to load`（只含三个代码/测试文件）。
- PR #360：https://github.com/joyworkon/Organize/pull/360
- CI 五项全绿：verify / e2e-test / sw-e2e / collab-e2e / db-test 均 SUCCESS。
- 已 `gh pr merge --squash --delete-branch`；master 同步至 `7466de1`（#360），
  本地与远程特性分支均已删除。

## 任务完成

无剩余事项。改动范围：panel 内部 + 新纯函数与单测；未动表/RLS/RPC/恢复/预览/冲突模块与父级 props。


