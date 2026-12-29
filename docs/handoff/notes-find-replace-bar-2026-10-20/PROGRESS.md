# notes-find-replace-bar 勘察（2026-10-20）

基线：`master` @ `f4ca023`（#471 calendar-keyboard-nav-chrome-year）。分支：`feat/notes-find-replace-bar`。本文件只留本地，不提交。

## 现状

- `SearchInNoteDialog`（`note-search-dialog.tsx`）是 `editor-dialog-backdrop` 居中 Modal，`aria-label="页面内搜索"`。关闭钮是裸 `<button>`，没有共享 `Button` 的 `focus-visible:ring`。
- 命中来自 `searchTextBlocks`：只扫 textblock；listItem / taskItem / tableCell / tableHeader 把 `pos` 归到父节点以便滚动高亮整行。每块一次、大小写不敏感、空查询返回空。跳转加 `organize-search-hit`，2.4s 后摘类；CSS 动画会淡出，不是常驻高亮。
- `tiptap-editor.tsx` 的 `onOpenSearchDialog` 走 `setDialog({ type: "search" })`，和评论 / 建议 / 移动共用 `EditorDialog`。`editor-dialogs.tsx` 在 `dialog.type === "search"` 渲染弹层。
- ⌘F / Ctrl+F 在 `createBlockKeydownHandlers`（`block-interaction.ts`）。菜单或 `hasOpenDialog()`（`role=dialog|menu|listbox`）时直接放行。只读视图仍打开搜索。回调名 `onOpenSearchDialog`，`block-interaction.test.ts` 断言次数，不改名。
- 共享按钮：`components/ui/button.tsx`（`ghost` + `icon` / `sm`，`focus-visible:ring-2`）。密度参考 `block-multi-select-bar`（`sticky`、`border`、`bg-background/95`、`shadow-sm`、`rounded-md`）。
- 全库没有 e2e / 单测依赖「页面内搜索」dialog 选择器。`global-hotkeys` 已列 ⌘F，不改文案。
- 附件面板复用 `.organize-search-hit`，2.4s 后自己摘类。

## 实现选择

- 纯函数放 `apps/web/lib/editor/note-find-replace.ts`（含 `searchTextBlocks` / `buildSnippet` / `SearchHit`）。`SearchHit` 增加 `textPos`（真正的 textblock 位置）；`pos` 仍是视觉父节点，给滚动和高亮用。`note-search-dialog.tsx` 再导出这些符号，旧测试导入路径不变。
- UI 改为同文件的 `NoteFindBar`，挂在 `organize-editor-shell` 内、`EditorContent` 之上。`role="search"`、`aria-label="页面内搜索"`。不用 backdrop，不用 `role="dialog"` / `role="listbox"`，避免 `hasOpenDialog()` 把 ⌘F 吃掉。
- 键盘：Enter 下一处、Shift+Enter 上一处、Esc 关闭。↑/↓ 同样切换当前命中并滚动（和计数、列表选中、高亮是同一索引）。替换框里 Enter 执行单处替换。结果列表保留，查询非空时展开，最大高度约 9rem。
- 当前命中在条打开期间保持 `organize-search-hit`（先清再加）。类改为常驻底色，关掉条或卸载时清掉。附件面板仍按原定时器摘类。
- 替换只改 textblock 内匹配区间，事务不换块、不改 type / id。marks 取匹配起点且父节点允许的那些。只读（`editor.isEditable === false`）隐藏替换并让纯函数返回 false / 0。
- 打开查找条时清掉 `EditorDialog`；其它 dialog 打开时关掉查找条。删除 `{ type: "search" }`。

## 完成报告（2026-10-20）

已合并。`master` @ `71fb3cc8c71a9e992cb654e061a70b5505aae565`，含祖先 `f4ca023`（#471）。本文件仍只留本地。

### 用户能感受到的变化

笔记页按 ⌘F / Ctrl+F 时，查找条贴在编辑器顶部，笔记留在原处。输入后显示当前是第几处（`N / M`），上一处 / 下一处、Enter、Shift+Enter、↑/↓ 在命中之间循环并滚到当前处，当前块有常驻高亮。可展开替换：替换当前命中的第一处后跳到下一处，全部替换按文档顺序每块只换第一处。只读笔记仍能查找，不出现替换。Esc 或关闭钮收起查找条并清掉高亮。

### 改动文件（squash `71fb3cc`，9 files，+865 / −186）

- `apps/web/lib/editor/note-find-replace.ts`（新）
- `apps/web/lib/editor/note-find-replace.test.ts`（新，11 个用例）
- `apps/web/components/editor/note-search-dialog.tsx`（查找条 UI，继续导出搜索纯函数）
- `apps/web/components/editor/note-find-bar.test.tsx`（新，4 个用例）
- `apps/web/components/editor/tiptap-editor.tsx`
- `apps/web/components/editor/editor-dialogs.tsx`
- `apps/web/components/editor/types.ts`
- `apps/web/components/editor/block-interaction.ts`（注释）
- `apps/web/app/globals.css`

功能提交：`66c4949`。PR：https://github.com/joyworkon/Organize/pull/472 。合并时间 `2026-10-20T04:46:39Z`。远程分支 `feat/notes-find-replace-bar` 已删除。

### 测试

- 新纯函数 11 + 查找条组件 4。原 `note-search-dialog.test.ts` 10 个搜索用例仍走同一导出。
- 提交前 `apps/web`：`npx tsc --noEmit` 通过，`npm run lint` 通过，`npx vitest run` 339 文件通过、1 跳过；2738 通过、2 跳过。
- CI run https://github.com/joyworkon/Organize/actions/runs/39370225209 ：verify、db-test、e2e-test、sw-e2e、collab-e2e 全绿后才 squash。

### 遗留

- 没有正则、整词、跨笔记搜索，也没有浏览器原生查找。
- 结果行是紧凑的原生按钮；关闭、上下、展开替换、替换、全部替换用共享 `Button`。
- `.organize-search-hit` 在类还在时是常驻底色。附件面板仍在约 2.4s 后自己摘类。
- 查询非空时结果列表一直展开，最大高度约 9rem。↑/↓ 移动的是当前命中，和计数、高亮同一索引。
- 本机 3000 / 3200 没有在听的进程，笔记页需要登录。没有在已登录页面上手点 ⌘F。行为由组件测试和 CI 覆盖。
