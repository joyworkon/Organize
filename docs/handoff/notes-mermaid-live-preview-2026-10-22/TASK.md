# 任务：笔记 Mermaid 图表实时预览编辑 + 选中工具栏

方向：笔记编辑体验（2026-10-19 起：功能 / 界面统一 / 用户体验；重点 笔记 / 画布 / 日历）。
上一任务：日历月格/全天行拖选新建跨天全天（PR #511 → master `f35f7d6`）。本轮轮到**笔记**。

## 现状问题（已查代码，执行者须复核）
- `apps/web/components/editor/extensions/mermaid-node.tsx`：块顶部只有「编辑源码」；编辑用 `editor-dialog` 全屏模态，**只有 textarea**，点「保存并渲染」才写回 `code` 属性并关窗。用户改图时看不到实时图形，对标 #503 公式浮层的体验明显落后。
- 选中 Mermaid 块没有像公式那样的选中工具栏（编辑 / 复制源码 / 删除）；只读角色也没有「复制源码」入口。
- 对话框用原生 `button`，未统一共享 `Button`；无 Esc/⌘Enter 契约说明；`looksLikeMermaid` 仅首行提示，语法错误要等保存后才在块上显示。
- 已有块内预览渲染（`loadMermaid` + svg）与 CSS（`.organize-mermaid*`、`.mermaid-editor-dialog`），可复用，不要另起渲染管线。

## 目标行为
A. **实时预览编辑浮层**（对齐 `math-editor-dialog.tsx` 体验，视觉用现有 editor dialog / token）：
   - 打开后左侧或上方为源码 textarea，右侧或下方为 **实时 Mermaid 预览**（draft 变化 debounce ≤300ms 重渲；渲染失败在预览区显示错误文案 + 保留上次成功 svg 或源码回退，与块内错误态一致）。
   - Enter 不关窗（多行）；⌘/Ctrl+Enter 保存并关闭；Esc 取消（不写回）；显式「取消」「保存」按钮。
   - 保留「首行不像图表类型」的轻提示；非法草稿仍允许保存源码（与公式「语法有误仍可保存」一致）。
   - 入口：块工具条「编辑源码」、双击预览区（可选加分）、选中工具栏「编辑」。只读 / `!editor.isEditable` 不打开编辑，只允许复制。
B. **选中工具栏**（可参考 `math-toolbar.tsx` portal 定位，或加强现有 `.organize-mermaid-toolbar`，二选一但交互要完整）：
   - 选中块时：编辑（可编辑时）、复制源码、删除（可编辑时）。
   - 复制成功/失败 toast；删除走编辑器 deleteRange / 等价命令，可 ⌘Z 撤销。
   - 工具栏不抢编辑器焦点（mousedown preventDefault）；Esc 把焦点交回块。
C. **实现落点**：
   - 抽 `renderMermaidPreview(code) → { svg | error }` 或复用现有 `loadMermaid` 逻辑到纯函数/小模块，便于单测（mock mermaid）。
   - 编辑浮层可新建 `mermaid-editor-dialog.tsx`（用共享 Dialog/Button），从 `MermaidView` 打开；勿把大段 UI 继续堆在 node 文件。
   - 不为样式重建 editor 实例；不改 mermaid 节点 attrs 名（仍只用 `code`）/ blockId / document JSON schema / revision / 保存队列 / 角色 RPC / ydoc 顺序；不在编辑器祖先加 transform/contain。
D. **不要做**：不新增强依赖；不改 oembed/粘贴 URL（#509）；不改 `[[` 页面链接（#506）；不重做公式（#503）。

## 涉及文件（预估）
- `apps/web/components/editor/extensions/mermaid-node.tsx`（瘦身、挂工具栏/对话框）
- 新增 `apps/web/components/editor/mermaid-editor-dialog.tsx`（及可选 `mermaid-toolbar.tsx` / `mermaid-render.ts`）
- `apps/web/app/globals.css`（仅扩展现有 mermaid/dialog token，统一间距）
- 单测：渲染纯函数、对话框打开/保存/Esc/实时预览错误、工具栏复制/删除
- 可选 e2e：插入 Mermaid → 编辑改 flowchart → 预览出现 → 保存后块内 svg 更新

## 约束
- 只用现有设计 token 与共享组件（`Button`、Dialog 等）。
- 保持现有 e2e 选择器；若改 `data-mermaid` / aria-label 须同步测试。
- 不杀 3000/3200；PROGRESS/TASK/PROMPT 只留本地不提交。

## 验收
1. 编辑浮层内改源码能看到实时预览；语法错有预览区提示但仍可保存。
2. ⌘/Ctrl+Enter 保存关闭；Esc/取消不写回；保存后块内预览更新。
3. 选中块可复制源码、可删除（可编辑时）；只读仅复制。
4. tsc / lint（零警告）/ vitest 全过；相关 e2e 过。
5. PR 描述先写用户能感受到的变化；CI 五项（verify、db-test、e2e-test、sw-e2e、collab-e2e）全绿后 squash 合并。
