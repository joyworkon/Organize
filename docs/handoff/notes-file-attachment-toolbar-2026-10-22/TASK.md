# 任务：笔记附件块——选中工具栏 + 斜杠插入

方向：笔记编辑体验（2026-10-19 起：功能 / 界面统一 / 用户体验；重点 笔记 / 画布 / 日历）。
上一任务：日历未排期托盘 + 拖入排期 + 拖动改期可撤销（PR #517 → master `6a43561`）。本轮轮到**笔记**。

## 用户能感受到的变化（目标）
在笔记里选中附件（PDF / zip / 视频 / 音频等）时，块上方出现和图片/代码块同风格的紧凑工具栏：可**重命名**、**下载**、**替换文件**、**打开**；只读笔记仍能下载/打开/复制链接。斜杠输入「附件 / 文件 / file」也能像插图片一样弹出文件选择器插入附件，不必先拖文件或翻气泡「+」菜单。

## 现状问题（已查代码，执行者须复核）
1. **附件块几乎是裸卡片**：`extensions/file-attachment.tsx` 的 NodeView 只有点击打开（视频/音频内联播放）；**没有**选中态工具栏。对比：图片有 `image-toolbar.tsx`，代码有 `code-block-toolbar.tsx`，Mermaid/公式有块顶栏。
2. **斜杠没有「附件」**：`block-commands.ts` 有 `image`（emit 后由编辑器接上传），没有 `file` / `attachment`。用户只能：拖入/粘贴、或气泡「+」→「上传附件」（`use-editor-upload.uploadAttachment`）。
3. **无法重命名显示名**：`attrs.name` 只在上传时写入；改文件名只能删了重传。
4. **下载不显眼**：卡片整块是「打开」；没有明确下载按钮（跨域时 `download` 属性可能无效，需兜底：新标签打开或 toast）。
5. **顶栏附件面板（E8）已存在**：`note-attachments-panel.tsx` 管列表跳转/删除，**本任务不重做面板**；工具栏删除可复用编辑器 `deleteRange`，与面板一致可 ⌘Z。

代码锚点：
- `apps/web/components/editor/extensions/file-attachment.tsx`
- `apps/web/components/editor/use-editor-upload.ts`（`insertFiles` / `uploadAttachment`）
- `apps/web/components/editor/block-commands.ts`（`image` emit 模式可参考）
- `apps/web/components/editor/tiptap-editor.tsx`（slash emit → upload 接线）
- `apps/web/components/editor/image-toolbar.tsx`（portal 定位、只读/可编辑分流）
- `apps/web/components/editor/note-attachments-panel.tsx`（勿破坏既有选择器/行为）
- `apps/web/app/globals.css`（`.file-attachment*`；扩展时用现有 token）

## 目标行为

### A. 选中工具栏（`FileAttachmentToolbar` 或等价）
- 选中 `fileAttachment` 节点时显示工具栏（portal + 视口内定位，对齐 image-toolbar）；失焦/取消选中隐藏。
- **可编辑**：
  - **重命名**：Popover/行内输入改 `attrs.name`（trim 空则回退「附件」）；一次事务，⌘Z 可撤销；IME Enter(229) 不误提交。
  - **替换文件**：打开文件选择（非图多选关闭，单文件）；走现有 `/api/upload`；成功更新 `src/name/size/mime`；失败 toast，保留旧块。图片类型：若用户选了图片，可插入为 image 替换本块，或拒绝并 toast「请使用图片块」——二选一写进 PROGRESS，优先「替换为图片块」体验更好。
  - **删除**：删节点，⌘Z 恢复。
- **可编辑 + 只读都有**：
  - **打开**：安全协议（http/https/blob；拒绝 javascript:）新标签打开 `src`。
  - **下载**：尽量触发下载（`a[download]` 或 fetch blob）；失败则 toast 并仍可「打开」。
  - **复制链接**：clipboard 写 `src`，成功/失败 toast。
- 视频/音频：工具栏同样出现（不要挡住 controls）；重命名改卡片旁文件名（音频区已有 name）。
- aria：工具栏 `role="group"` `aria-label="附件工具栏"`；按钮有稳定 aria-label。

### B. 斜杠「附件」
- `block-commands.ts` 新增命令：`id: "file"`（或 `attachment`），label「附件」，keywords 含 附件/文件/file/upload/pdf。
- `run`：与 `image` 一样 `emit(editor, "file", pos)`（或专用事件），由 `tiptap-editor` 接到后调用 `uploadAttachment` / `insertFiles` 于该 pos（替换当前空段落）。
- 取消文件框：不插入空块、不留残缺 fileAttachment。
- 嵌套上下文：若当前不允许块级附件，行为对齐 `insertFiles` 已有兜底（插文末或 toast），写清于 PROGRESS。

### C. 不要做
- 不重做附件管理面板；不改 `/api/upload` 契约；不引入 PDF.js / 预览库（PDF 仍卡片+打开；预览可后续）。
- 不改 blockId / document JSON 字段名 / revision / 保存队列 / 角色 RPC / ydoc 顺序。
- 不在编辑器祖先加 `transform`/`contain`。
- 不做画布/日历；不改图片工具栏本身。

## 涉及文件（预估）
- `extensions/file-attachment.tsx`（NodeView 接选中态 + 挂工具栏）
- 新增 `file-attachment-toolbar.tsx`（+ 单测）
- `block-commands.ts` + 相关 test
- `tiptap-editor.tsx` / `use-editor-upload.ts`（slash 接线；可选 `uploadAttachmentAt(pos)`）
- `globals.css`（工具栏 class，复用 `.organize-image-toolbar` 密度或平行 `.organize-file-toolbar`）
- e2e：至少 1 条——斜杠插附件（可 mock upload）→ 选中 → 重命名可见 → 只读仍可打开/复制；兼容既有 media/attachments 测试

## 约束
- 只用现有设计 token 与共享 `Button` / `Popover` / `DropdownMenu` / `@/components/icons`；零新依赖。
- 保持现有 e2e 选择器（`[data-file-attachment]`、附件面板等）；改 aria 须同步测试。
- 不杀 3000/3200；PROGRESS/TASK/PROMPT 只留本地不提交。

## 验收
1. 选中附件出现工具栏；可编辑可重命名/替换/删除；只读可打开/下载/复制链接。
2. 斜杠「附件」能选文件并插入 `fileAttachment`（或图片走 image）；取消选择不留空块。
3. ⌘Z 可撤销重命名与删除；上传失败不丢旧附件。
4. tsc / lint（零警告）/ vitest 全过；相关 e2e 过。
5. PR 描述先写用户能感受到的变化；CI 五项全绿后 squash 合并。
