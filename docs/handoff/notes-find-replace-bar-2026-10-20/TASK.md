# notes-find-replace-bar-2026-10-20 — 笔记页内查找条 + 替换（⌘F）

> 执行 Agent：**Grok Build grok-4.7**
> 难度：中高（把居中弹层改成编辑器内固定查找条；命中导航 + 文本替换纯函数；不动 blockId / 协作保存顺序）
> 规划：Organize 接力看护 / 五狗；方向：**笔记** / 构思画布 / 日历 UX（用户可感知的查找替换）

仓库：`/Users/k/Documents/ZCode/Organize`。基线：master **`f4ca023`**（#471 calendar-keyboard-nav-chrome-year 刚合并）。只做下面这一件事，不要扩大到评论/建议 Button 统一、目录 mobileSheet、斜杠菜单。

## 用户能感受到的变化

在笔记里按 ⌘F（Ctrl+F）不再弹出挡视野的居中对话框：顶部出现一条固定查找条，能看到「第 N / 共 M 处」、用按钮或 Enter / Shift+Enter 上下跳转，并可展开「替换」对正文做单处/全部替换。关闭钮与操作钮和别处一样用共享 Button，焦点环一致。

## 现状问题（已查代码，master `f4ca023` / #471）

1. **页内搜索是居中 Modal**（`apps/web/components/editor/note-search-dialog.tsx` + `editor-dialogs.tsx` 在 `dialog.type === "search"` 时渲染）：挡正文、关了才继续写；关闭是裸 `<button>`，没有共享 `Button` 的 `focus-visible:ring`。
2. **只有「跳转列表」没有替换**：`searchTextBlocks` 按 textblock 命中并 `scrollIntoView` + 2.4s `organize-search-hit` 闪一下；没有「当前命中」常驻高亮，没有 Replace / Replace all。
3. **接线在编辑器对话框槽**（`tiptap-editor.tsx` ≈ L406 `onOpenSearchDialog: () => setDialog({ type: "search" })`）：查找与块评论/建议/移动共用 `EditorDialog` 互斥槽，体验上像「又一个弹层」，不像文档内查找。
4. **帮助已列 ⌘F**（`global-hotkeys.tsx`「页内搜索块」）——发现性够，缺的是交互本身。

已有、不要重做：`searchTextBlocks` / `buildSnippet` 命中粒度与归属父节点（listItem/taskItem/tableCell）逻辑；⌘F 在 `block-interaction.ts` 的守卫；斜杠/块菜单/Bubble Button 统一（#461/#464 一带）；页面评论空态（#469 后 notes-page-comments-empty-state）；侧栏树（#469）。

## 目标行为

### A. 固定查找条（替换 Modal）

1. ⌘F / Ctrl+F（编辑器聚焦、既有 `createBlockKeydownHandlers` 路径）打开**编辑器壳内顶部**的查找条（建议挂在 `tiptap-editor` 根节点内、`EditorContent` 之上，或笔记内容列顶部；**不要**再用 `editor-dialog-backdrop` 全屏遮罩）。
2. 条上至少包含：
   - 查询输入（自动 focus；placeholder 可保留「搜索本页内容…」）
   - 命中计数文案：**有命中**时显示 `当前索引 / 总数`（1-based，如 `2 / 5`）；无查询显示空或提示；有查询零命中显示 `0 / 0` 或「无结果」
   - 「上一处」「下一处」：共享 `Button variant="ghost" size="icon"`（或 `sm`），带 `aria-label` / `title`
   - 「关闭」：共享 `Button`，Esc 同等关闭并清高亮
3. **键盘**：
   - `Enter` → 下一处（循环）；`Shift+Enter` → 上一处
   - `Escape` → 关闭查找条（不要关掉整页）
   - ↑/↓ 仍可用于结果列表（若保留列表）；若去掉列表，↑/↓ 也可绑上一处/下一处——二选一写进 PROGRESS，保持一致
4. **当前命中**：跳转时滚动到块并加上 `organize-search-hit`（可复用现有 class）；查找条打开期间切换上下处时更新高亮（先清旧再加新）；关闭条时务必清掉所有 `.organize-search-hit`。
5. **可选但推荐**：查询非空时在条下方保留紧凑结果列表（复用现有 snippet UI），点击某行跳到该命中并同步「当前索引」。若空间紧，可默认折叠、点计数展开——优先保证条本身完整。

### B. 替换（单处 / 全部）

1. 查找条提供「替换」展开（Button 切换或 chevron）：展开后出现替换输入 +「替换」+「全部替换」。
2. **只改 textblock 文本内容**，通过 TipTap/ProseMirror 事务写入：
   - 保留节点 `attrs`（尤其 **block `id` / UniqueID**）、marks 能保则保；做不到完美 marks 时允许整段 text 重写为 plain + 原 marks 丢弃，但 **禁止**删块、改 type、改 list/table 结构、换 blockId。
   - 「替换」：对**当前命中**的首个大小写不敏感匹配子串替换为替换串，然后自动跳到下一处（若还有）。
   - 「全部替换」：按文档顺序对所有命中各替换首个匹配（与 `searchTextBlocks`「每块只列一次」一致），返回替换次数；完成后刷新命中列表/计数。
3. 抽出可单测纯函数（新建 `apps/web/lib/editor/note-find-replace.ts` 或扩 `note-search-dialog.tsx` 旁模块）：
   - 继续导出/复用 `searchTextBlocks` / `buildSnippet` / `SearchHit`
   - `replaceFirstInText(text, query, replacement): { next: string; did: boolean }`（大小写不敏感找首匹配，替换时保持原串大小写策略：用 replacement 原文覆盖匹配区间即可）
   - `applyReplaceAtHit(editor, hit, query, replacement): boolean`（定位 textblock，改 text，dispatch；失败返回 false）
   - `applyReplaceAll(editor, query, replacement): number`
4. **只读 / viewer**：查找条仍可打开（只读跳转）；替换控件隐藏或 disabled（与 `editor.isEditable === false` 对齐）。
5. **不做**：正则、全词匹配、循环替换对话框、改浏览器原生查找、跨笔记搜索。

### C. 接线与清理

1. `tiptap-editor.tsx`：`onOpenSearchDialog` 改为打开查找条状态（如 `setFindBarOpen(true)`），**不要**再 `setDialog({ type: "search" })`。
2. `EditorDialog` 类型里的 `{ type: "search" }` 与 `editor-dialogs.tsx` 分支可删除或保留为空操作并加注释——避免死代码；若删类型，检查所有引用。
3. 关闭其它 dialog / 卸载编辑器时关闭查找条并清高亮。
4. 样式：现有 token（`border`、`bg-background/95`、`shadow-sm`、`rounded-md`）；可参考 `block-multi-select-bar` 密度；**不要**在 editor 祖先加 `transform` / `contain`。
5. 关闭钮、上/下、替换相关动作一律共享 `Button`（`apps/web/components/ui/button.tsx`）。

### D. 测试

- 扩展 `note-search-dialog.test.ts`（或新 `note-find-replace.test.ts`）：`replaceFirstInText`、整文档 `applyReplaceAll` 后 textblock 文本变化且 **heading/paragraph 的 id attrs 不变**、大小写不敏感、空 query 不改文档、codeBlock/callout 内段落可替换。
- 组件测（可选轻量）：打开条显示计数；下一处更新 aria/计数；Esc 关闭。
- 既有 `block-interaction.test.ts` 里 ⌘F 仍应触发打开回调（改名可同步断言）。

## 改哪些文件

- 必改：`apps/web/components/editor/note-search-dialog.tsx`（重构为查找条 UI，或拆成 `note-find-bar.tsx` + 保留搜索纯函数导出）
- 必改：`apps/web/components/editor/tiptap-editor.tsx`（查找条状态与挂载；⌘F 接线）
- 必改：`apps/web/components/editor/editor-dialogs.tsx` + 必要时 `types.ts`（去掉 search 弹层分支）
- 必改/新建：`apps/web/lib/editor/note-find-replace.ts`（或同目录纯函数）+ 单测
- 扩展：`note-search-dialog.test.ts` / 新测试文件；`block-interaction` 相关测若回调名变
- 按需：`apps/web/app/globals.css`（查找条布局 class；优先复用 token，少加新皮肤）
- 一般不改：`page.tsx` 保存/协作、`block-command-menu`、评论 API、TOC、ydoc/revision/queue

## 约束（必须遵守）

- 只用现有 design token 与共享 `Button`；不引入新 UI 库。
- 不为排版重建 editor 实例；不在 editor/canvas 祖先加 `transform` / `contain`。
- **不改** `blockId` / document 结构 JSON 形态以外的文本替换、`revision` / queue / role RPC / ydoc 保存顺序。
- 不改斜杠触发、Bubble、块菜单、评论/建议对话框（另任务）、目录 TocMinimap。
- 保持现有 e2e 选择器稳定；若有依赖「页面内搜索」dialog `aria-label` 的测试，改为查找条等价可访问名并更新断言，勿删覆盖。
- 不 force push、不直推 master；不杀 3000/3200；不覆盖 clone。PROGRESS.md 只留本地不提交；开 PR 后不推 docs-only/PROGRESS。

## 验收标准

- [ ] ⌘F 打开顶部查找条（无全屏 backdrop）；Esc / 关闭钮关掉并清高亮。
- [ ] 有命中时显示 `N / M`，上一处/下一处与 Enter / Shift+Enter 循环跳转，当前块有可见高亮。
- [ ] 可编辑时：单处替换与全部替换只改文本、保留块 id；只读时不能替换。
- [ ] 操作钮为共享 `Button`，Tab 可见焦点环；深浅色正常。
- [ ] `tsc` / lint / vitest 全过；开 PR，CI 五项（verify / db-test / e2e-test / sw-e2e / collab-e2e）全绿后 squash 合并。

## 推荐分支

`feat/notes-find-replace-bar`

## 完成定义

本地 tsc + lint + vitest 绿 → 推分支 → `gh pr create`（描述先写用户能感受到的变化）→ CI 五项全绿 → `gh pr merge --squash --delete-branch` → 切回 master 并 `git pull --ff-only`。PROGRESS.md 写完成报告（用户变化、文件、测试数、PR、合并提交、遗留）。额度约 3% 写本目录 `HANDOFF.md` 后停。
