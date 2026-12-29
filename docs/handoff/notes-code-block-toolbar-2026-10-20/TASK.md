# 任务：笔记代码块工具栏——语言 / 复制 / 换行（notes-code-block-toolbar-2026-10-20）

> 执行 Agent：Codex（ChatGPT App CLI 0.163，模型 **gpt-6.1-sol**）
> 难度：中（CodeBlock NodeView + 语言 attr + 复制/换行；不动 blockId / 协作保存顺序；不引入语法高亮库）
> 规划：Organize 接力看护；方向：**笔记** UX（Kode 2026-10-19：笔记/画布/日历；用户可感知的块操作）
> 轮换：接在 notes-image → canvas-page-outline → notes-multi-block → calendar-allday-timed-drag-convert（#484 / `bc814bc`）之后，本轮回 **笔记**

仓库：`/Users/k/Documents/ZCode/Organize`。基线：master（刚合并 `#484` / `bc814bc`，以 `git pull` 后最新 master 为准）。只做下面这一件事，不要扩大范围。

## 用户能感受到的变化（目标）

在笔记里选中或聚焦一个代码块时，块上方出现一条紧凑工具栏：能选语言（Plain / JavaScript / TypeScript / Python…）、一键复制全部代码、开关自动换行。只读笔记仍能复制。语言会写进块属性并随导出保留；旧文档没有语言的代码块外观与以前完全一样。

## 现状问题（已查代码）

1. **代码块几乎是裸的 `pre/code`**：来自 `StarterKit` 的 `codeBlock`（`editor-extensions.ts` 未单独配置），`globals.css` 只有 `.organize-editor pre` 的背景/等宽样式。没有选中态工具栏。
2. **`language` 属性已在导出链路里用，却没有 UI**：`lib/export/tiptap-to-md.ts` / `tiptap-to-html.ts` / `clipboard` 测试会读 `attrs.language`；用户无法在编辑器里设置语言，斜杠插入也是空 `codeBlock`。
3. **没有复制按钮**：要复制只能手选文本；对比图片块已有工具栏（#481）、Mermaid / HTML 嵌入已有块顶工具条。
4. **长行只能横向滚动**：没有「自动换行」开关；窄屏或手机上长命令很难读。
5. **无语法高亮依赖**（`package.json` 无 lowlight / highlight.js / shiki）——本任务**不要**引入高亮库；只做语言标签 + 复制 + 换行。

代码锚点（实盘）：

- `apps/web/components/editor/editor-extensions.ts` — `StarterKit.configure(...)` 含默认 `codeBlock`
- `apps/web/app/globals.css` — `.organize-editor pre` / `pre code`
- `apps/web/components/editor/image-toolbar.tsx` + `extensions/resizable-image.tsx` — 选中态工具栏模式可参考（共享 `Button` / Popover / portal）
- `apps/web/components/editor/extensions/mermaid-node.tsx`、`html-embed.tsx` — 块内顶栏（`contentEditable={false}`）模式可参考
- `apps/web/components/editor/block-commands.ts` — 斜杠「代码块」插入
- `apps/web/lib/export/tiptap-to-md.ts` / `tiptap-to-html.ts` — 已读 `language`
- `apps/web/components/editor/block-utils.ts` — `BLOCK_ID_TYPES` 已含 `codeBlock`

**不做**：语法高亮（不装 lowlight/shiki/prism）；行号；折叠长代码；主题配色切换；改 bubble「行内代码」；改块菜单「转换成」；多选批量改语言；API/加载诚实性；画布/日历；重建 editor。

## 目标行为

### A. 代码块 NodeView + 选中/聚焦工具栏
- 用 TipTap `CodeBlock`（或 `StarterKit` 关掉内置 `codeBlock` 后自行 `CodeBlock.extend`）挂 **React NodeView**：
  - 内容洞用 `NodeViewContent`（保持可编辑、IME、协作、UniqueID/`id` 不变）。
  - 选中节点 **或** 光标在代码块内时显示工具栏；失焦且未选中则隐藏（或仅保留极轻语言角标——优先与图片一致：选中/聚焦才出完整工具栏）。
- 视觉：与 `organize-image-toolbar` / bubble 密度一致；共享 `Button`、`Popover`/`DropdownMenu`、现有 token；放在块上方或块顶内侧，**不要**给编辑器祖先加 `transform`/`contain`。
- 只读（`editor.isEditable === false`）：仍显示「复制」；隐藏语言选择与换行开关（或换行只读可见但 disabled——选一种写清；推荐只读仅复制）。

### B. 语言（写入已有 `language` 属性）
- 工具栏「语言」按钮 → 紧凑菜单/下拉，预设列表（至少）：
  - （纯文本 / Plain）→ `language: null` 或 `""`（与 TipTap 默认一致，**旧文档无 language 时 getJSON 行为不变**）
  - `javascript`、`typescript`、`tsx`、`python`、`bash`、`json`、`css`、`html`、`markdown`、`sql`、`go`、`rust`、`java`、`c`、`cpp`、`yaml`、`toml`、`plaintext`
- 标签中英文均可（菜单显示「JavaScript」「Python」「纯文本」等）；写入 attrs 用小写 id。
- 设置后：`data-language`（或 TipTap 默认 class `language-xxx`）与导出链路一致；**一次 Undo 可撤销语言变更**。
- 可选：菜单顶部「自定义…」小输入（回车提交）；没有把握可只做预设列表。
- **禁止**新增破坏性 schema；不要改 `id`；不要为语言再加第二个属性名。

### C. 复制全部代码
- 「复制」按钮：把该代码块纯文本（节点 `textContent`，保留换行）写入 `navigator.clipboard`；成功 toast「代码已复制」，失败 toast 提示（对齐 `image-toolbar` 复制路径）。
- 不依赖用户先选中文本；只读可用。

### D. 自动换行（可选属性 `wrap`）
- 「自动换行」切换：开启后 CSS `white-space: pre-wrap`（或 `pre-wrap` + `overflow-wrap`），关闭恢复现有 `pre` 横向滚动。
- 用**新增可选属性** `wrap`（默认 `false` / 缺省 = 现有表现）。旧文档无 `wrap` 时渲染与序列化与改前一致（单测断言）。
- 渲染为 `data-wrap="true"` 或 class `is-wrap`；样式写在 `globals.css` 代码块区块。
- 若发现协作/序列化有风险：可改为**仅本机会话**的 UI 状态（不写文档），但优先持久化 `wrap`；选定后在 PROGRESS 写明。

### E. 斜杠 / 转换成 回归
- 斜杠插入代码块、块菜单「转换成 → 代码块」、bubble「代码块」切换：仍可用；新块默认无语言、不换行。
- 选中代码块时**不要**同时弹出文字 bubble 工具栏（与图片块策略一致；若现有已抑制则保持）。

### F. 测试
- 纯函数（语言归一化、从节点取可复制文本、wrap 默认）+ 组件/扩展测：
  - 设语言 → attrs.language；Undo 还原
  - 无 language / 无 wrap 的旧 JSON → getJSON 关键字段表现与默认一致（或不出现破坏性字段）
  - 复制调用 clipboard（mock）
  - 只读隐藏编辑控件、保留复制
- 既有 export / find-replace / combination-regression / list-backspace 涉及 codeBlock 的测试继续绿。

## 建议改动文件

- 新增：`apps/web/components/editor/extensions/code-block.tsx`（或 `code-block-node.tsx`）+ `code-block-toolbar.tsx` + 测试；可选 `lib/editor/code-block-language.ts` 放语言列表与归一化
- 改：`apps/web/components/editor/editor-extensions.ts`（StarterKit `codeBlock: false`，挂自定义 CodeBlock）
- 改：`apps/web/app/globals.css`（`.organize-code-block*` / wrap / 工具栏）
- 一般不改：`tiptap-editor.tsx`（除非需抑制 bubble）、`block-commands.ts`（除非插入时要带默认 attrs）、导出（已支持 language）

## 验收标准

- [ ] 聚焦/选中代码块出现工具栏；可选语言并写入 `language`；导出 Markdown/HTML 带语言；Undo 一次还原。
- [ ] 「复制」一键复制整块纯文本；只读可用；失败有 toast。
- [ ] 「自动换行」可开关；默认关 = 旧文档外观；开启后长行换行可读。
- [ ] 无 language / 无 wrap 的旧文档 getJSON（关键字段）与改前兼容；blockId 保留。
- [ ] 未引入语法高亮库；未重建 editor；未改 revision / 队列 / 角色 RPC / ydoc 保存顺序；未在祖先加 transform/contain。
- [ ] 仅用现有 design tokens + 共享组件；本地 `tsc` / `lint` / `vitest run` 全绿；开 PR；CI 五项全绿后 squash 合并。

## 约束（硬）

- 只用现有 design tokens / 共享组件；**不引入**新 UI 库或语法高亮库。
- **不为排版重建 editor 实例**；不改 blockId / document JSON 结构约定（只允许可选 `wrap` 默认关 + 使用已有 `language`）/ revision / 队列 / 角色 RPC / ydoc 保存顺序。
- 不在编辑器/浮层祖先加 `transform` / `contain`。
- 保持现有 e2e 选择器；必要时同步改测试。
- **不做**：语法高亮、行号、Mermaid/HTML 嵌入改动、图片工具栏、多选、API/加载诚实性、画布、日历。
- 不 force push、不直推 master；不杀 3000/3200；不覆盖 clone。
- `PROGRESS.md` 仅本地；开 PR 后不推纯文档提交。额度约 3% 写本目录 `HANDOFF.md`。

## 推荐分支

`feat/notes-code-block-toolbar`
