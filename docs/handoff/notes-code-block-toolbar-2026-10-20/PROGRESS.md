# PROGRESS — notes-code-block-toolbar-2026-10-20

> 执行：ZCode（模型 id `account:bigmodel-individual-coding-plan/claude-fable-5-1`，GLM-5.3 通道）
> 分支：`feat/notes-code-block-toolbar`（基于 master `bc814bc` / #484）
> 本文件仅本地，不提交。

## 1. 勘察结论（2026-10-20）

### 现状
- `editor-extensions.ts` 用 `StarterKit.configure({ heading, history? })`，codeBlock 走 StarterKit 内置默认（无单独配置、无 NodeView）。
- `@tiptap/extension-code-block@2.27.2` 已在 pnpm store（StarterKit 的依赖），但 **不是 `apps/web` 直接依赖**；pnpm 严格模式下不能直接 import（AGENTS.md 的 `@tiptap/core` 同类坑）。仓库已有先例：`extension-details` / `extension-unique-id` 等以 pinned `2.27.2` 加成直接依赖。→ 加 `@tiptap/extension-code-block: 2.27.2`（不新增任何包下载，不是高亮库）。
- TipTap CodeBlock 合同（dist 源码核对）：`content: 'text*'`、`marks: ''`、`code: true`、`defining: true`；属性 `language` `{ default: null, rendered: false }`，HTML 解析自 `code.language-xxx`，渲染到 `<code class="language-xxx">`；没有 `wrap`。
- `globals.css` 1093–1116：`.organize-editor pre`（muted 背景、等宽、`padding: 1rem 1.25rem`、`overflow-x: auto`、`margin: 0 0 var(--organize-block-gap)`）、`pre code` 透明。白空格靠 UA `pre { white-space: pre }`，无作者覆盖，故长行横向滚动。
- 导出链路：`tiptap-to-md.ts` 读 `attrs.language` 写 fence；`tiptap-to-html.ts` 写 `<pre data-language="xx">`；`clipboard.test` 也读 language。无 UI 可设置。
- 斜杠/块菜单/bubble：`block-commands.ts` 以 `{ type: "codeBlock", content: [] }` 插入/替换（不带 attrs → 走 schema 默认）；bubble `toggleCodeBlock()`。
- bubble 抑制：`block-interaction.ts#shouldShowTextToolbar` 只对 `NodeSelection(image)` 抑制；codeBlock 未抑制。
- `BLOCK_ID_TYPES` 含 codeBlock（UniqueID 以 `data-id` 渲染）；`BlockStyle` 全局属性 `backgroundColor` 对 codeBlock 渲染 `data-block-background` + inline `style`（CSS 2326 一组 `[data-block-background]` 规则会覆写 pre 的内边距——现状如此）；`SectionCardDecorations` 全局属性 `sectionStart` → `data-section-start`。
- DOM 依赖：`block-interaction.ts` `TEXTBLOCK_SELECTOR` 含 `pre`（用 `querySelector` 向下找，NodeView 包一层后仍能命中）；`tiptap-editor.tsx:946` 触屏用 `closest("[data-id]")` 找块 → 需要 `data-id` 仍在 pre 或其祖先上。deep-link 用节点 decoration（`id="block-..."`）自动落到 NodeView 外层 dom，无需处理。e2e 无代码块选择器。
- 图片块参考（#481）：`ResizableImageView` 以 `selected || focused` 决定渲染 `ImageToolbar`；toolbar 通过 `createPortal(body)` + `position: fixed`、`getBoundingClientRect` + ResizeObserver + scroll/resize 监听定位到块上方；容器 `onMouseDown preventDefault` 防编辑器失焦；属性变更用 `closeHistory` 包裹保证独立 Undo 步；`DropdownMenuContent onCloseAutoFocus preventDefault`。
- `@tiptap/react` ReactNodeView 合同（dist 核对）：`NodeViewWrapper` 外层 inline `white-space: normal`；`NodeViewContent` inline `white-space: pre-wrap`（可被 `style` 覆盖）；真正 contentDOM 由 TipTap 创建（默认 div，可用 `contentDOMElementTag` 指定 `code`），inline `white-space: inherit`，追加进 `[data-node-view-content]` 元素内。渲染属性（HTMLAttributes）默认 **不** 落到外层元素，除非传 `attrs` 选项；`HTMLAttributes` prop 只在 mount 时给、不随 update 刷新 → 在组件内用 `getRenderedAttributes(node, editor.extensionManager.attributes)`（`@tiptap/core` 导出）实时算并挂到 pre 上。`selected` prop 只要选区覆盖节点就为 true（含 Cmd+A / 跨块拖选）→ 不能直接当"显示工具栏"的依据。
- 单测现状：没有测试使用 `buildEditorExtensions`；codeBlock 相关测试（export / find-replace / combination-regression / list-backspace / note-search-dialog）都自己装 StarterKit，不受本次装配改动影响。NodeView 组件测试模式见 `resizable-image.test.tsx`（手动 `createRoot` 渲染 View、`editor.on("transaction", render)`、stub ResizeObserver / getBoundingClientRect、mock `navigator.clipboard`）。

### 设计决策
1. **装配**：`StarterKit.configure({ codeBlock: false })` + 自定义 `OrganizeCodeBlock = CodeBlock.extend({...})` 挂 `ReactNodeViewRenderer(CodeBlockView, { contentDOMElementTag: "code" })`。DOM：`div.react-renderer.node-codeBlock > div[data-node-view-wrapper].organize-code-block > pre[...渲染属性] > code(contentDOM)`，与原 `pre > code` 结构同形，`.organize-editor pre` 现有 CSS 直接复用；渲染属性（`data-id` / `data-block-background` / style / `data-section-start` / `data-wrap`）由组件实时挂在 **pre** 上（与改前位置一致，触屏 `closest("[data-id]")` 与块背景样式表现不变）。
2. **wrap**：新增可选属性 `wrap: { default: false }`，`parseHTML: data-wrap="true"`，`renderHTML` 仅 true 时输出 `data-wrap="true"`；pre 上 inline `white-space: pre | pre-wrap`（必须 inline，因 NodeViewContent 默认 inline pre-wrap）。持久化进文档（与 details `open`、image `width` 先例一致）；旧文档 getJSON 会多出 `wrap: false`（schema 默认值，与 `language: null` 同类），`getHTML` 不变。
3. **工具栏显隐**（纯函数 `codeBlockSelectionState`）：`NodeSelection` 恰好落在本块 → `"node"`；选区完全在块内 → `"inside"`；否则 `"none"`。显示 = `node`，或 `inside && 选区为空(光标)` 且（只读 或 编辑器聚焦 或 语言菜单打开）。块内非空文字选区不显示（避免与文字 bubble 重叠）；只读不要求聚焦（只读根元素不可聚焦）。
4. **bubble 抑制**：`shouldShowTextToolbar` 的 NodeSelection 抑制从 `image` 扩到 `image | codeBlock`。
5. **复制**：以提交时 `doc.nodeAt(pos).textContent` 写 clipboard；toast「代码已复制」/「复制失败」。
6. **语言写入**：`closeHistory` 前后包裹的 `setNodeMarkup`（同图片），独立一步 Undo；写小写 id；`"" → null`。预设列表之外的既有值（如 markdown 导入的 `kotlin`）在菜单里作为「当前」项展示并可保留。
7. 不动：`tiptap-editor.tsx`（除无需）、`block-commands.ts`、导出、blockId、revision、保存队列、ydoc。

## 2. 执行记录
- [x] 同步 master（已在 `bc814bc`），建分支 `feat/notes-code-block-toolbar`
- [x] 勘察并写本节
- [x] `@tiptap/extension-code-block@2.27.2` 加为直接依赖（pnpm install --offline，lockfile 仅 importer 块 +3 行，无下载）
- [x] `lib/editor/code-block-language.ts`（纯函数）+ `code-block-language.test.ts`（9 用例）
- [x] `components/editor/extensions/code-block.tsx`（NodeView + wrap 属性）+ `components/editor/code-block-toolbar.tsx`
- [x] `editor-extensions.ts`：StarterKit `codeBlock: false` + `OrganizeCodeBlock`（紧随 StarterKit，keymap 优先级与原位置相当）
- [x] `block-interaction.ts`：`shouldShowTextToolbar` 对 `NodeSelection(image|codeBlock)` 抑制（`BLOCK_TOOLBAR_NODE_TYPES`）
- [x] `globals.css`：`pre[data-wrap]` 折行规则、NodeView 高亮类映射回 pre（选中/多选/转换/深链）、`.organize-code-block-toolbar`（与图片工具栏同 token 同层级）
- [x] 测试：`code-block.test.tsx`（12 用例：旧 JSON 序列化逐字一致、语言+Undo、wrap+Undo、clipboard 复制/失败 toast、只读仅复制、气泡抑制、块背景落在 pre）+ `code-block.integration.test.tsx`（真实 buildEditorExtensions + EditorContent 装配 1 用例）
- [x] 本地验证：`tsc --noEmit` ✓、`next lint` ✓、`vitest run` 370 文件 / 3030 用例全绿 ✓
- [x] 浏览器实测（mock 模式 dev 3100 + Playwright 临时脚本，未提交）：``` 输入规则建块、`pre>code` DOM、data-id 在 pre、caret 工具栏显隐、语言菜单选 Python 后焦点回编辑器、wrap 开 pre-wrap、复制含换行、⌘Z×2 还原、blur 隐藏、块内文字选区不出工具栏；flushSync 警告为 dev 首编译 Fast Refresh 一次性现象，4 轮复测未再现
- [x] 提交 `8c475e8`（11 文件 +855/-1），推分支，开 PR **#485**
- [x] CI 首轮 `verify` 被 Critical/High 依赖审计挡下：新披露 GHSA-r7fv-28h4-cvq7（markdown-it@14.3.0，经 `@tiptap/pm > prosemirror-markdown` 引入，master 同样中招，与本任务代码无关）。按仓库既有 overrides 形式补 `markdown-it@<14.3.2: ^14.3.2`（解析到 14.3.3），提交 `7b6ce77`
- [x] CI 五项全绿（verify 3m15s / db-test 2m49s / e2e-test 9m19s / sw-e2e 4m8s / collab-e2e 12m6s）→ `gh pr merge 485 --squash --delete-branch` → master 已回 `b38bc18`，本地/远程特性分支已删

## 3. 完成报告（2026-10-20）

- **用户能感受到的变化**：笔记里点进或选中代码块，块上方出现紧凑工具栏——语言下拉（18 预设 + 既有自定义语言，纯文本=清除；写入已有 `language` 属性，导出 Markdown/HTML 带语言，⌘Z 一次还原）；「复制代码」整块纯文本（含换行）进剪贴板 + toast，只读/分享浏览模式保留复制（只读隐藏语言与换行开关）；「自动换行」开关（默认关=横向滚动旧观感，开启 pre-wrap 长行折行），随文档持久化；旧文档代码块外观与序列化不变、块 id 保留；整块选中不再叠文字气泡。附带修复：markdown-it 高危审计（master 亦受益）。
- **改动文件**（squash `b38bc18`，13 个）：
  - 新增 `apps/web/components/editor/extensions/code-block.tsx`（NodeView+wrap）、`apps/web/components/editor/code-block-toolbar.tsx`、`apps/web/lib/editor/code-block-language.ts`（纯函数）及三个测试文件（`.test.ts` / `.test.tsx` / `.integration.test.tsx`）
  - 修改 `editor-extensions.ts`（StarterKit `codeBlock:false` + OrganizeCodeBlock）、`block-interaction.ts`（NodeSelection 抑制集合）、`globals.css`（wrap 折行 / 高亮类映射 / 工具栏样式）、`apps/web/package.json` + `pnpm-lock.yaml`（直接依赖 `@tiptap/extension-code-block@2.27.2`）、根 `package.json` + lockfile（markdown-it override）
- **测试**：新增 22 个（纯函数 9 + 组件/扩展 12 + 真实装配集成 1）；全量 `vitest run` 370 文件 / 3030 用例全绿；`tsc --noEmit`、`next lint` 全绿；mock 模式浏览器实测通过
- **PR / 合并**：PR **#485**，squash 合并提交 **`b38bc18`**（master，父 `bc814bc`），特性分支已删
- **所用模型**：`account:bigmodel-individual-coding-plan/GLM-5.3`（ZCode；接替撞 usage limit 的 Codex gpt-6.1-sol）
- **遗留 / 备注**：
  - markdown-it override 是为过审计门禁的仓库级修复（新披露 advisory，master 本身也会红），建议知悉
  - dev 首编译时出现过一次 React「flushSync in lifecycle」警告（Fast Refresh 重挂载与 NodeView 创建相撞），4 轮复测未再现，生产构建与 CI 无此告警
  - 未做（按 TASK 范围）：语言菜单自定义输入框（可选项，预设+既有自定义值已覆盖主路径）、语法高亮（明令禁止）
  - 触屏设备：点按代码块出光标即显示工具栏（与显隐规则一致），无需 hover

### 实现要点备忘
- NodeView DOM：`.react-renderer.node-codeBlock > div[data-node-view-wrapper].organize-code-block > pre[渲染属性] > code(contentDOM, TipTap 创建)`；`NodeViewContent as="pre"` 且 inline `white-space: pre|pre-wrap`（NodeViewContent 自带 inline pre-wrap，CSS 盖不住，必须 inline 覆盖）。
- 渲染属性来自 `getRenderedAttributes(node, editor.extensionManager.attributes)`（`HTMLAttributes` prop 不随 update 刷新，不能用）；其中 style 字符串经 `inlineStyleToObject` 转 React style 对象。
- `change()` 用 `closeHistory` 前后包裹 + 若原选区是本块 NodeSelection 则 `setNodeMarkup` 后补 `setSelection(NodeSelection)`（textblock 的 NodeSelection 经 ReplaceAroundStep 会映射成光标，不同于 image 原子节点）。
- 语言菜单（Radix DropdownMenu 受控）：`onValueChange` / `onEscapeKeyDown` 置 refocus 标记；`onCloseAutoFocus` preventDefault 后按标记 `editor.view.focus()` 并 `setInteracting(false)`（interacting 保持到关闭动画结束，避免工具栏闪烁/消失）。
