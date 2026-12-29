# 构思画布：自由形状（矩形 / 椭圆）

方向：功能 / 用户体验（构思画布）。一个 PR 做完。轮次：画布（上一任务 notes-mermaid-live-preview #512 → master `d282c8b`）。

## 现状问题（已在 master `d282c8b` 勘察确认）

规格 `docs/idea-canvas-plan.md` 增量列「形状和连线」：连线已由 #498 交付，便签已由 #510 交付，但**仍没有矩形/椭圆等几何形状**。用户画流程/分区只能用色底便签凑，不能拉一块色块当背景框或节点。

1. `CanvasFreeItemBlock` 仅 `text | image`（`model.ts`）；添加面板「自由放置」只有自由文本 / 自由图片 / 便签。
2. 连接线已能挂在任意自由元素上——缺的是可缩放、可填色、无正文的几何节点。
3. 自由元素高度由内容测量（文本）或图片比例算出，**不持久化**；形状必须自带可缩放高度（建议写在 shape block 上）。

不要重做：#510 便签、#498 连接线、#507 大纲排序、#501 转自由定位、#495 链接卡、对齐/分布/层级/缩放/吸附/剪贴板。

## 目标行为（用户能感受到的）

1. **添加面板 → 自由放置**：新增「矩形」「椭圆」两个入口（现有图标：`CheckSquare` / `Circle` 或同库最接近的方形/圆形，禁止手写 SVG / 禁止 lucide）。
   - 在视口中心新建对应自由形状；默认宽≈160、高≈100（ellipse 同外包矩形）、`style.background: "blue"`（或 gray，二选一写死并在单测钉住）、`style.radius: 8`（仅矩形生效；椭圆忽略 radius）。
   - 创建后选中；形状不可进文本编辑（无 textarea）。
   - `aria-label`：`新建矩形` / `新建椭圆`。
2. **渲染**：色底用现有 `--cv-bg-*`；矩形圆角用现有 radius；椭圆用 `border-radius: 50%`（或等价 clip）。选中有现有选区框 + 缩放手柄 + 连接端口。
3. **属性栏**（选中形状时标题「自由形状」）：
   - 形状种类切换 rect ↔ ellipse（一次 apply 可撤销）；
   - 背景色板（与便签/版面同一套 `SwatchRow` + `CANVAS_BG_KEYS`，可清空回默认 card 底）；
   - 圆角（仅 rect 显示，沿用现有滑杆）；
   - 图层（上移/下移/置顶/置底，复用现有 free layer 控件）；
   - **不提供**「移入区块…」（形状仅自由定位；隐藏或禁用并说明）。
4. **缩放**：四角/边手柄可改宽高；高度写入 shape block（见模型），宽度仍在 `CanvasFreeItem.width`。⌘Z 一次撤销整次拖动手势。
5. **连接线 / 多选 / 复制 / 删除 / 吸附**：与其它自由元素一致；删除形状级联删连接线（现有逻辑）。
6. **预览/只读**：无添加入口；可看、可选（若只读本就不能选则保持现状）。
7. **不做**：三角形/箭头多边形、描边色与线宽独立控件、旋转、锁定、PNG 导出、板内模块形状、新 npm 依赖、改 schemaVersion（保持 2，仅扩展允许的 block type）、改 CAS/保存队列/ydoc。

## 模型建议（实现时可微调，但须可校验、可撤销）

```ts
// 仅允许出现在 freeItems[].block，不要插入版面 columns
interface CanvasShapeBlock {
  id: string;
  type: "shape";
  kind: "rect" | "ellipse";
  /** 内容区高度（世界坐标，不含 BLOCK_CHROME）；缩放时更新 */
  height: number;
  style?: CanvasBlockStyle; // 用 background / radius
}
```

- `CanvasFreeItemBlock = CanvasTextBlock | CanvasImageBlock | CanvasShapeBlock`
- `freeItemHeight`：shape → `max(MIN, block.height) + BLOCK_CHROME`
- `validation.ts`：自由容器允许 shape；版面 column 内若出现 shape → 报错；kind/height/style 校验；旧文档无 shape 仍通过
- `commands.ts`：`createFreeShape(doc, { x,y,width,height,kind,background? }, newId?)`；`updateFreeItemBlock` 支持 kind/height；resize 路径更新 height
- 剪贴板 copy/paste、duplicate 覆盖 shape
- 备份/未知字段：沿用现有「校验拒绝非法」语义，不另开 schemaVersion

## 建议改动面

- `apps/web/lib/canvas/model.ts`、`validation.ts`、`layout.ts`（`freeItemHeight`）、`commands.ts`、`clipboard.ts`（若需）
- `apps/web/components/canvas/canvas-add-panel.tsx`、`canvas-workspace.tsx`、`canvas-free-item.tsx`、`canvas-property-bar.tsx`、`free-resize` / scene 测量旁路（shape 不进文本 measurer）
- 测试：`commands.test.ts`、`validation.test.ts`、`layout` 自由高度、属性栏/面板轻量测；e2e `canvas-free-shapes.spec.ts`（1440：添加矩形+改色+缩放；390 或暗色截图可选）
- 保持现有 e2e 选择器；新按钮稳定 `aria-label`；自由节点仍 `data-free-item-id`

## 界面约束

- 只用现有设计 token、共享 `Button` / `SwatchRow`、`@/components/icons`
- 不在画布祖先加 `transform`/`contain`
- 不改 blockId 生成策略以外的 ID 语义；不改 revision/CAS/角色 RPC

## 验收标准

- 点「矩形」「椭圆」→ 视口中心出现对应色块并选中；可拖、可缩放、可连线；⌘Z 撤销创建。
- 属性栏可改种类/背景/（矩形）圆角；清空背景回到默认底；无「移入区块」。
- 旧画布（无 shape）打开/保存不报错；带 shape 的文档 PATCH 校验通过。
- 本地 tsc / lint（零警告）/ 相关 vitest 全过；相关 e2e 过。
- CI 五项（verify、db-test、e2e-test、sw-e2e、collab-e2e）全绿后 squash 合并。
