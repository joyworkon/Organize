# 笔记 · 图片块工具栏与大图查看（notes-image-block-toolbar-viewer-2026-10-20）

方向：功能 / 界面统一 / 用户体验（笔记）。一个 PR 完成。

## 现状问题（已查代码）
- `components/editor/extensions/resizable-image.tsx`：图片块只有「选中后右缘一个拖拽手柄」和「双击恢复自适应宽度」两种操作。
  - 没有任何针对图片的工具栏：不能一键设成 50% / 75% / 100% / 自适应，不能对齐（居左/居中/居右），不能改替代文字（alt），不能替换图片、复制图片链接、下载/打开原图，删除只能靠键盘或块菜单。
  - 不能放大查看：点图片没有大图查看，长图/截图在窄栏里看不清。
  - 手柄只在右边，居中/右侧图片拖起来不顺；没有键盘调宽方式；手柄只有 `title` 提示。
  - 双击是「恢复自适应宽度」，属于隐藏操作，用户很难发现，还容易误触。
- 全仓库没有图片大图查看组件（rg lightbox/ImageViewer 无结果）。
- 阅读页（library/reading）里的图片同样无法点开大图（可顺手复用同一查看器，非必需）。

## 目标行为
A. **图片工具栏**：选中图片（点击或键盘选中节点）时，图片上方浮出一条紧凑工具栏（视觉和现有 bubble-toolbar / editor-popover 统一，用现有 token 与 `components/ui` 组件、`components/icons` 图标）：
   - 宽度预设：自适应 / 50% / 75% / 100%（换算成现有 `width` px 属性或 null；不得新增破坏性格式），当前档位高亮。
   - 对齐：居左 / 居中 / 居右。用**新增的可选属性** `align`（默认 null = 现有表现，旧文档解析与序列化结果完全不变；渲染为 `data-align`）。若实现中发现会改动既有文档 JSON 或协作行为，放弃对齐并在 PR 里说明。
   - 替代文字：点开小弹层（复用 editor-popover 或 prompt-dialog 风格）编辑 `alt`，回车保存、Esc 取消。
   - 替换图片：走 `use-editor-upload.ts` 现有上传链路（含失败回退 base64 的既有策略），替换当前节点 `src`，保留宽度/对齐/alt。
   - 更多：复制图片链接、在新标签打开原图/下载、删除图片。删除走一次可撤销的编辑器事务（Ctrl/Cmd+Z 能恢复）。
   - 只读 / 查看者角色：工具栏只显示查看相关按钮（放大、打开原图、复制链接），不显示编辑操作。
B. **大图查看**：工具栏「放大」按钮、以及只读模式下单击图片，打开全屏查看层：深色遮罩、图片适应屏幕居中、滚轮/按钮缩放、拖动平移、双击切换适应/100%、Esc 或点遮罩关闭并回焦点；有 alt 时底部显示。可复用到阅读页图片（可选）。抽成共享组件（例如 `components/ui/image-viewer.tsx` 或 editor 下），不引入新库。
C. **调宽手感**：
   - 左右两侧都有手柄（居中图片两边对称缩放、居右图片拖左手柄），拖动时显示当前宽度百分比/像素小标签。
   - 手柄可键盘操作：聚焦后 ←/→ 每次 ±16px（Shift ±64px），Home=最小、End=最大；`role="separator"` 配 `aria-valuenow/min/max`。
   - 去掉「双击恢复自适应」这一隐藏操作（改为工具栏「自适应」按钮）；编辑模式下双击改为打开大图查看。
D. 移动端（≤768px）：工具栏可横向滚动不溢出屏幕，按钮触控尺寸 ≥ 36px；查看层支持双指缩放（pointer events 即可）。

## 涉及文件（预估）
- `components/editor/extensions/resizable-image.tsx`（NodeView、属性）
- 新增图片工具栏组件、图片查看器组件（+ 测试）
- `components/editor/use-editor-upload.ts`（暴露替换 src 的能力，复用现有上传）
- `components/editor/tiptap-editor.tsx`（若需挂载/只读判断）
- `app/globals.css` 中 `.organize-image*` 样式（对齐、双手柄、工具栏、查看层）
- `components/editor/extensions/media-blocks.test.ts` 等相关测试
- 可选：阅读页图片接入查看器

## 约束
- 只用现有设计 token 和共享组件，不引入新 UI 库；不为排版重建 editor 实例。
- 不改 blockId 规则 / document JSON 结构（只允许新增默认 null 的可选 `align` 属性）/ revision / 保存队列 / 角色 RPC / ydoc 保存顺序。
- 不在编辑器/画布祖先加 transform/contain（查看层用 portal 挂到 body）。
- 保持现有 e2e 选择器（`.organize-image`、`.organize-image-frame`、`.organize-image-resizer` 等），必要时同步改测试。
- 不破坏 bubble-toolbar、块菜单、拖块、多选块现有行为；选中图片时不要同时弹出文字 bubble 工具栏。

## 验收标准
1. 选中图片出现工具栏；四档宽度、三种对齐、alt 编辑、替换、复制链接、打开原图、删除都可用，且全部可 Ctrl/Cmd+Z 撤销。
2. 无 `align` 的旧图片渲染与序列化与改动前完全一致（单测断言 getJSON/getHTML 不变）。
3. 大图查看：打开、缩放、平移、双击切换、Esc/遮罩关闭、关闭后焦点回到图片；只读模式单击图片可打开。
4. 双侧手柄 + 键盘调宽可用，带 aria 值；拖动时有尺寸标签。
5. 查看者角色看不到编辑按钮。
6. 新增/更新单测与组件测试；本地 `npx tsc --noEmit`、`npm run lint`、`npx vitest run` 全过；CI 五项全绿后 squash 合并。
7. PR 描述先写用户能感受到的变化，再写技术细节和视觉变化（附浅色/深色/手机截图更好，截图只留本地也可）。
