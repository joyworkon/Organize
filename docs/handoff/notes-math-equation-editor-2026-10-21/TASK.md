# 笔记：公式（Math）编辑与选中工具栏

分支：`feat/notes-math-equation-editor`　｜　领域：笔记　｜　日期：2026-10-21

方向：功能 / 界面统一 / 用户体验（笔记）。一个 PR 完成。

## 现状问题（已查代码）

公式节点已存在（KaTeX），但编辑体验停留在原生级 `showPrompt`，和图片/代码/Mermaid 块的工具栏差距明显：

1. **插入与编辑全靠单行 prompt，没有实时预览**
   - `apps/web/components/editor/extensions/math.tsx`：点击公式 → `showPrompt({ title: "编辑公式（LaTeX）", defaultValue: latex })`；确认后才改 `latex` 属性。输入时看不到 KaTeX 渲染，错公式只能猜。
   - `tiptap-editor.tsx` 斜杠/嵌套 `math` 路径、`bubble-toolbar.tsx` 的「公式区块」「行内公式」同样走 `showPrompt`（标题「输入 LaTeX 公式」）。
   - `components/ui/prompt-dialog.tsx` 是单行 `Input`，长公式难写，也无预览区。

2. **选中公式没有工具栏**
   - 对比：`image-toolbar.tsx`（宽度/alt/替换/复制/删除）、代码块工具栏、`mermaid-node.tsx` 顶栏「编辑源码」+ 对话框带源码区。
   - 公式选中后只能再点一次打开 prompt；不能复制 LaTeX、不能行内↔区块互转、删除只能靠键盘/块菜单。
   - 只读/查看者角色：点公式仍会尝试打开编辑 prompt（`handleClick` 未判断 `editor.isEditable`）。

3. **键盘与触屏弱**
   - 节点是 atom；无「Edit / Enter 打开编辑器」的明确键盘路径；Esc/焦点回公式无统一约定。
   - 移动端单行 prompt 写长公式很痛苦。

4. **样式仅有 hover**
   - `globals.css` `.math-inline` / `.math-block`：只有 hover 背景；无选中态与工具栏样式对齐其它块。

**不做**：引入新公式库（继续用现有 `katex`）；公式自动补全/符号面板大库；改 `latex` 属性名或 JSON 结构；语法高亮；API/加载诚实性；画布/日历；重建 editor 实例。

## 目标行为（用户能感受到的变化）

在笔记里插入或选中公式时，不再弹出干巴巴的单行输入框；而是打开带 **实时 KaTeX 预览** 的编辑浮层，并能从紧凑工具栏复制源码、在行内/区块间切换、删除。只读笔记只能复制源码，不能改。

### A. 统一的公式编辑浮层（插入 + 再编辑）
- 新建共享组件（建议 `components/editor/math-editor-popover.tsx` 或仿 `mermaid-node` 的 dialog）：
  - 多行 textarea 编辑 LaTeX（IME 友好：composing / keyCode 229 时 Enter 不提交）。
  - 下方（或右侧宽屏）**实时预览**：复用现有 `katex.renderToString` + `escapeHtml` 兜底；空内容显示占位；非法公式显示错误样式但不崩。
  - 按钮：取消 / 保存；Esc 取消并回焦点；点遮罩关闭等同取消。
  - 用现有 `Dialog` / `EditorPopover` / 与 Mermaid 对话框同一套 chrome（token + `components/ui`），不引入新 UI 库。
- 替换所有 `showPrompt` 公式入口：
  - `math.tsx` 点击编辑
  - `bubble-toolbar.tsx` 行内公式 / 公式区块
  - `tiptap-editor.tsx` 嵌套/斜杠 emit `math` 路径
- 保存写回既有 `latex` 属性；空字符串允许（渲染为空公式占位，与现网一致或明确为空则删除——优先保留空 latex 与现网一致）。

### B. 选中态公式工具栏
- 选中 `inlineMath` 或 `mathBlock`（NodeSelection）时，在公式上方（portal，仿 `organize-image-toolbar`）显示紧凑工具栏：
  - **编辑**：打开上述浮层（默认填入当前 latex）。
  - **复制 LaTeX**：`navigator.clipboard.writeText(latex)` + toast「公式源码已复制」；失败有 destructive toast。
  - **转为行内 / 转为区块**：在 `inlineMath` ↔ `mathBlock` 之间替换节点，保留 `latex`；一次事务，可 ⌘Z 撤销。若当前已是目标类型则按钮高亮或隐藏对侧。
  - **删除**：删除节点，可撤销。
- 只读 / `!editor.isEditable`：只显示「复制 LaTeX」（可选：查看预览，不要编辑/转换/删除）；点击公式本身不再打开编辑器。
- 选中公式时不要同时弹出文字 bubble 工具栏（与图片块约定一致；查 bubble `shouldShow`）。

### C. 键盘
- 公式节点聚焦/选中后：`Enter` 或 `Mod+E` 打开编辑浮层（仅可编辑时）。
- 浮层内：`Mod+Enter` 保存；`Esc` 取消。
- 工具栏按钮可 Tab 聚焦，有 aria-label。

### D. 视觉
- 选中态：`.math-inline` / `.math-block` 与其它 atom 块选中环一致（现有 `ProseMirror-selectednode` 可加强，勿破坏行内基线）。
- 工具栏密度对齐 `organize-image-toolbar` / bubble；移动端工具栏可横滑，触控 ≥36px。

## 改哪些文件（预计）

- `apps/web/components/editor/extensions/math.tsx`（NodeView：可编辑判断、打开浮层、键盘）
- 新增 `math-editor-popover.tsx`（+ 单测）和/或 `math-toolbar.tsx`
- `apps/web/components/editor/bubble-toolbar.tsx`（入口改浮层；测例同步）
- `apps/web/components/editor/tiptap-editor.tsx`（嵌套 math 路径）
- `apps/web/app/globals.css`（工具栏 / 选中 / 预览区，仅用 token）
- 单测：math NodeView、浮层预览、inline↔block 转换、只读不编辑
- 可选 e2e：`e2e/notes-math-equation.spec.ts`（插入 → 预览 → 保存 → 复制 → 转换）

## 验收

1. 斜杠「公式区块」、bubble「行内公式/公式区块」、点击已有公式，都打开带实时预览的浮层；保存后 KaTeX 正确；取消不改文档。
2. 选中公式出现工具栏；复制 / 行内↔区块 / 删除可用且可 ⌘Z；只读只有复制，点击不编辑。
3. 旧文档（已有 `inlineMath`/`mathBlock` + `latex`）JSON/HTML 往返与改前一致（单测）；不改属性名、不加破坏性新必填字段。
4. 本地 tsc、lint、vitest 全过；相关/新增 e2e 过；CI 五项（verify、db-test、e2e-test、sw-e2e、collab-e2e）全绿后 squash 合并。

## 约束

- 只用现有设计 token 与共享组件（`components/ui`、`components/icons`）；不引入新 UI/公式库（katex 已在用）。
- 不为排版重建 editor 实例；不改 blockId / document JSON 结构（仅使用已有 `latex`）/ revision / 队列 / 角色 RPC / ydoc 保存顺序。
- 不在编辑器祖先加 `transform`/`contain`（浮层/工具栏用 portal）。
- 保持现有 e2e 选择器；`.math-inline` / `.math-block` / `data-math-inline` / `data-math-block` / `data-latex` 语义保留，必要时同步改测试。
- 不破坏 bubble、块菜单、拖块、多选既有行为。
