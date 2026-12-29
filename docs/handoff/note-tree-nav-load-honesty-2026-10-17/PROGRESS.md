# PROGRESS — 面包屑与「移动到」对话框的笔记树加载失败诚实提示

任务：`NoteHierarchyBar` 与 `NoteMoveDialog` 新增可选 `loadError` / `onRetry` props，
page.tsx 传 `noteTreeLoadError` / `loadNoteTree`；不传时渲染与现状完全一致。

## 步骤 1：同步与建分支 ✅

- `git checkout master && git pull origin master` → HEAD = `d6f9e7d`（#364），与基线一致。
- 分支：`fix/note-tree-nav-load-honesty`。

## 步骤 2：核对任务描述三点现状 ✅

逐条核对，全部属实：

1. **`components/notes/note-hierarchy-bar.tsx` 属实**：props 只有 `noteId/title/icon/parentNoteId/notes/onParentChange`，
   无 loadError。面包屑路径 = `[...ancestors, 当前笔记]`（55 行）；`notes=[]` 且 `parentNoteId` 非空时
   `getNoteAncestors` 返回空，显示「笔记 › 当前笔记」，视觉上等同顶层笔记。
   「更改父页面」弹层（Popover，76–120 行）候选为空/旧快照，无任何提示。
2. **`components/notes/note-move-dialog.tsx` 属实**：props 只有 `open/onOpenChange/noteId/noteTitle/currentParentId/notes/onConfirm`，
   无 loadError/onRetry。树失败时候选列表（`getParentCandidates`）为空/旧快照，仅显示「没有匹配的页面」，无提示无重试。
3. **page.tsx 挂载点属实**：`NoteHierarchyBar` 在 1532 行、`NoteMoveDialog` 在 1810 行，均只传 `notes={allNotes}`；
   `noteTreeLoadError` state 在 168 行，`loadNoteTree` 在 330 行；`NoteChildPages`（1766 行）已接收
   `loadError={noteTreeLoadError}` `onRetry={() => void loadNoteTree()}`（#364 的接线参考）。
   `page.test.tsx` 47/50 行对两组件的 mock 均为 `() => null`（忽略 props），加 props 不会破坏。

参考物：`lib/notes/note-tree-load.ts`（`NOTE_TREE_LOAD_ERROR_MESSAGE = "子页面加载失败"`）、
`components/notes/note-child-pages.tsx`（alert 写法）、`app/globals.css` 966–986（`.note-child-pages-error` 样式）。

## 步骤 3：实现 ✅

- 3a `note-hierarchy-bar.tsx`：新增可选 props `loadError` / `onRetry`。面包屑路径数组在
  `loadError && parentNoteId && ancestors.length === 0` 时插入 `loadFailed` 占位段
  （`note-hierarchy-placeholder`，文字「上级页面」，title/aria-label「上级页面加载失败」）；
  弹层搜索框下方 loadError 时渲染 `note-tree-load-error` role="alert
  （loadError +「，候选列表可能不完整」）+ 仅传 onRetry 时渲染「重试」。「顶层笔记」与候选照常。
- 3b `note-move-dialog.tsx`：新增可选 props `loadError` / `onRetry`；候选列表容器上方渲染同款
  alert + 重试。提交错误块 / 顶层笔记选项 / handleConfirm 全部未动。
- 3c `page.tsx`：`NoteHierarchyBar`（~1532）与 `NoteMoveDialog`（~1812）各加
  `loadError={noteTreeLoadError}` `onRetry={() => void loadNoteTree()}`。
- 3d `globals.css`：追加 `.note-hierarchy-placeholder`（灰色占位段）与 `.note-tree-load-error`
  （+ button 两级，视觉对齐 `.note-child-pages-error`），未改任何已有规则。

不传两个新 props 时：占位段条件含 `Boolean(loadError && ...)` 恒 false，alert 块 `loadError &&` 恒
不渲染 → 与旧渲染完全一致。

## 步骤 4：单测 ✅

- `components/notes/note-hierarchy-bar.test.tsx`（7 例）：无 loadError 有/无父链旧行为；
  loadError+父页面+空快照出现占位段（含 title/aria-label 断言）；loadError+祖先存在不出现；
  loadError+真顶层不出现。弹层部分经 `.click()` 打开 Radix Popover（v1.1.20 触发器是 onClick，
  jsdom 可直接开）验证 alert 文案、重试回调、「顶层笔记」照常；无 loadError 无 alert。
- `components/notes/note-move-dialog.test.tsx`（5 例）：受控 `open` 直接渲染。无 loadError 旧行为；
  loadError 出现 alert +「，候选列表可能不完整」+ 顶层笔记/候选照常；点重试调 onRetry；
  未传 onRetry 时无重试按钮。Radix Dialog 在 jsdom 下渲染稳定，无需抽小组件。
- 两文件 PointerEvent polyfill 写法对齐 `note-page-menu.test.tsx`（`globalThis as { PointerEvent: typeof MouseEvent }`）。
- `page.test.tsx` 对两组件 mock 为 `() => null`（忽略 props），未改、未坏。

## 步骤 5：本地验证 ✅（退出码）

- `corepack pnpm -C apps/web exec tsc --noEmit` → 0
- `corepack pnpm -C apps/web lint` → 0（No ESLint warnings or errors）
- `corepack pnpm -C apps/web exec vitest run` → 0；244 files / 1861 passed | 2 skipped
  （`window.focus not implemented` 是 lib/platform/notifications-click.test.ts 的既有 jsdom 警告，非失败）

## 步骤 6：提交 / PR / 合并 ✅（已收官）

- 分支提交：`be9b60d` `fix(notes): surface note tree load failures in breadcrumb and move dialog`（6 文件，+337/−1）
- PR：https://github.com/joyworkon/Organize/pull/365
- CI 五项全绿（verify 3m12s / db-test 2m30s / e2e-test 8m53s / sw-e2e 4m23s / collab-e2e 9m48s），一次通过，无重跑
- `gh pr merge --squash --delete-branch` → master `536ddab`；本地/远程特性分支已删，master 已同步
- 工作区干净（仅未跟踪的 docs/handoff/*，按约定保持未跟踪）

## 任务完成，无剩余事项
