# 笔记：标注块（Callout）与折叠块（Toggle/Details）体验升级

分支：feat/notes-callout-toggle-blocks　｜　领域：笔记　｜　日期：2026-10-21

## 现状问题（已查代码）
- `apps/web/components/editor/extensions/callout.tsx`（124 行）：emoji 选择器是手搓的绝对定位 div，`onMouseLeave` 就关闭——触屏无法用、键盘完全不可达（无焦点、无方向键、无 Esc、点外不关只靠鼠标移开）；图标 span 不是按钮，无 aria；只读/查看者角色也能点开改图标；标注块只有一种底色，无法区分「提示/成功/警告/危险/中性」等语义；24 个固定 emoji，不能搜索/没有「移除图标」。
- 折叠块（`editor-extensions.ts` 里 `Details/DetailsSummary/DetailsContent`，open 已持久化）：只能点小三角切换；没有键盘快捷（在 summary 里无法用键盘展开/收起）；收起后在 summary 末尾回车、在空 summary 退格等边界行为需要检查；折叠三角与 Callout 的视觉（圆角、内边距、hover、聚焦环）和其他块不统一。
- 块菜单/斜杠菜单里没有「转换为标注」「标注颜色」入口（需查 `block-commands.ts`、块操作菜单）。

## 目标行为
1. **Callout 图标选择器**：图标改为真正的 `<button>`（aria-label「更换图标」、aria-haspopup），用共享 `components/ui/popover.tsx`（或现有菜单原语）弹出；网格支持方向键移动、Enter/Space 选中、Esc 关闭并把焦点还给图标按钮、点外关闭；顶部一个小搜索框按关键词过滤（中英文关键词各给几个即可，内置表，不引入新库）；提供「移除图标」。触屏点按可用。只读/无编辑权限时图标不可点（沿用编辑器 `editable` 判断）。
2. **Callout 语义色调**：新增可选属性 `tone`（default/info/success/warning/danger，默认 `default` = 现在的样子），只用现有设计 token（globals.css / DESIGN.md 里已有的语义色变量，浅色+深色都要对）；选择器 popover 里带一排色调切换；块操作菜单（若有「颜色」类入口）也能改。**兼容约束**：未设置 tone 的旧文档渲染与 HTML/JSON 输出保持不变（renderHTML 只在非 default 时写 `data-tone`）；先确认协作/服务端是否有共享 schema（packages/、collab 服务），如需同步则同步，若加属性有风险则在 PR 里说明并退回只做色调以外的部分。
3. **折叠块**：summary 内 `Mod+Enter`（或项目已有约定的键）切换展开/收起，三角按钮可 Tab 聚焦、有 aria-expanded；收起状态下在 summary 末尾回车新建同级段落而不是钻进隐藏内容；空 summary 退格行为合理（不吞掉整个块里的内容）。斜杠菜单「折叠列表」项保持可用。
4. **视觉统一**：Callout 与折叠块的圆角、内边距、hover、聚焦环、与相邻块的间距对齐 DESIGN.md/现有块样式；移动端 390 宽度正常。
5. 块菜单/斜杠菜单：提供「标注」插入（若已有则确认可用）和「转换为标注」（若块转换菜单存在）。

## 改哪些文件（预计）
- apps/web/components/editor/extensions/callout.tsx（重写 NodeView）
- apps/web/components/editor/editor-extensions.ts（Details 键盘扩展，或新建 extensions/details-keyboard.ts）
- apps/web/components/editor/block-commands.ts / 块操作菜单（入口）
- apps/web/app/globals.css（callout/details 样式，仅用 token）
- 新增单测/组件测 + e2e：`e2e/notes-callout-toggle.spec.ts`

## 验收
- 键盘全程可操作 Callout 图标/色调选择；Esc 还焦点；点外关闭；触屏可用；只读不可改。
- 旧文档（无 tone）JSON/HTML 输出不变（写单测）。
- 折叠块键盘切换、回车/退格边界有测试。
- 本地 tsc、lint、vitest 全过，新 e2e 过；CI 五项全绿后 squash 合并。

## 约束
只用现有设计 token 和共享组件，不引入新 UI 库/emoji 库；不为排版重建 editor 实例；不改 blockId/revision/队列/角色 RPC/ydoc 保存顺序；不在编辑器祖先加 transform/contain；保持现有 e2e 选择器（`data-callout`、`.callout-emoji` 等，必要时同步改测试）。
