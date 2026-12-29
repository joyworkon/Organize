# 构思画布：画笔手绘（自由笔迹）

方向：功能 / 用户体验（构思画布）。一个 PR 做完。轮次：画布（上一任务 notes-emoji-shortcode #523 → master `1508100`）。

## 现状问题（已在 master `1508100` 勘察确认）

构思画布已有自由文本/图片/便签（#510）、矩形椭圆形状（#513）、连接线（#498）、锁定（#521）、查找（#519）、PNG 导出（#516），但**无法手绘**：用户想圈重点、随手画箭头/草图，只能用形状或连线凑。代码里没有任何 pen/draw/freehand 相关实现。

`CanvasFreeItemBlock = CanvasTextBlock | CanvasImageBlock | CanvasShapeBlock`（`apps/web/lib/canvas/model.ts`）。

不要重做：便签、形状、连接线、锁定、查找、导出、对齐/分布/层级/缩放手柄/吸附/剪贴板/多选。

## 目标行为（用户能感受到的）

1. **进入画笔模式**：添加面板「自由放置」新增「画笔」入口（`aria-label="画笔"`，图标用 `@/components/icons` 里现有最接近的笔/铅笔图标，禁止手写 SVG、禁止直接引 lucide）；快捷键 `P` 切换画笔模式（输入框/编辑态内不触发，走现有 canvas-shortcuts 机制并加进快捷键说明对话框）；`Esc` 退出。画笔模式时光标为十字/笔形，画布顶部或工具区显示一个小状态提示「画笔模式 · Esc 退出」（用现有 token/共享组件）。
2. **绘制**：画笔模式下在空白处（也可越过其它元素）按下拖动，实时显示笔迹；松开后生成一个自由笔迹元素并保持画笔模式可继续画。单击不拖（点数 < 2 或包围盒极小）不生成。画笔模式下不触发框选/平移/拖动元素（双指/空格平移若现有支持则保留）。
3. **笔迹元素**：SVG path 渲染（平滑：二次贝塞尔中点平滑或等价）；颜色用现有画布色板 token（默认深色前景，如 `--cv-fg` 或现有最接近 token）；线宽 细/中/粗 三档（默认中）。点坐标按元素左上角归一化存储，保存前做简化（如 Ramer–Douglas–Peucker 或按距离抽稀），单条笔迹点数上限（如 1000）。
4. **选中与编辑**：退出画笔模式后，笔迹和其它自由元素一样可选中、拖动、多选、复制粘贴、删除、对齐、层级、锁定、连线（若连接端口对笔迹不合理可不提供，但需与现有逻辑一致不报错）。缩放手柄可等比/非等比缩放（点按宽高比例缩放渲染即可）。属性栏标题「笔迹」：颜色色板、线宽三档、图层控件；不提供「移入区块」。
5. **撤销**：一次绘制 = 一次 ⌘Z 撤销；属性修改各一次可撤销。
6. **预览/只读**：无画笔入口，`P` 不生效；笔迹正常显示。PNG 导出、缩略图/小地图里笔迹能显示（导出若走现有渲染路径会自动包含，需确认；缩略图至少不报错，可按 block 处理）。
7. **不做**：橡皮擦、压感、荧光笔透明度、手写识别、新 npm 依赖、改 schemaVersion（保持现值，仅扩展允许的 free block type）、改 CAS/保存队列/ydoc/revision/角色 RPC。

## 模型建议（实现时可微调，但须可校验、可撤销）

```ts
// 仅允许出现在 freeItems[].block，不能插入版面 columns
interface CanvasInkBlock {
  id: string;
  type: "ink";
  /** 归一化前的内容高度（世界坐标，不含 BLOCK_CHROME），宽度仍在 CanvasFreeItem.width */
  height: number;
  /** 相对元素左上角、按原始 width/height 的坐标；扁平数组 [x0,y0,x1,y1,...] 或 {x,y}[] 均可 */
  points: number[];
  /** 生成时的原始宽高，用于缩放渲染 */
  baseWidth: number; baseHeight: number;
  strokeWidth: 2 | 4 | 8;
  color?: CanvasColorKey; // 复用现有色板 key
}
```

- `validation.ts`：自由容器允许 ink；版面 column 出现 ink 报错；points 长度偶数、上限、有限数值；strokeWidth 枚举；旧文档无 ink 仍通过。
- `layout.ts`：`freeItemHeight` 对 ink 用保存的 height（同 shape 思路）。
- `commands.ts`：`createFreeInk(doc, { x, y, width, height, points, ... }, newId?)`；`updateFreeItemBlock` 支持 color/strokeWidth；resize 更新 width/height。
- 剪贴板、duplicate、查找（board-find 跳过即可）、list-summary 覆盖 ink 不报错。
- 绘制中的临时笔迹只在本地状态，不写文档；松开才一次 apply。

## 建议改动面

- `apps/web/lib/canvas/model.ts`、`validation.ts`、`layout.ts`、`commands.ts`、`clipboard.ts`、`list-summary.ts`、新 `ink.ts`（平滑/简化/归一化纯函数 + 单测）
- `apps/web/components/canvas/canvas-add-panel.tsx`、`canvas-workspace.tsx`、`canvas-viewport.tsx` / `use-canvas-pointer.ts`（画笔模式指针分支）、`canvas-free-item.tsx`（ink 渲染）、`canvas-property-bar.tsx`、`canvas-shortcuts.ts`、`canvas-shortcuts-dialog.tsx`、`canvas-store.ts`（工具模式状态）
- 测试：`ink.test.ts`、`commands.test.ts`、`validation.test.ts`、快捷键测试、属性栏轻量测；e2e `canvas-freehand-pen.spec.ts`（1440：进入画笔→拖动画一笔→生成元素→Esc 退出→选中改线宽→⌘Z；390 窄屏可选截图）

## 界面约束

- 只用现有设计 token、共享 `Button` / `SwatchRow`、`@/components/icons`
- 不在画布/编辑器祖先加 `transform`/`contain`
- 保持现有 e2e 选择器；新按钮稳定 `aria-label`；笔迹节点仍带 `data-free-item-id`
- 不改 blockId 生成策略、revision/CAS/队列/角色 RPC/ydoc 保存顺序

## 验收标准

- 点「画笔」或按 `P` → 拖动出现实时笔迹 → 松开生成可选中的笔迹元素；连续画多笔；Esc 退出。
- 笔迹可拖动、缩放、复制粘贴、删除、改颜色/线宽、调层级、锁定；⌘Z 一次撤销一笔。
- 预览/只读不能画但能看；旧画布打开保存不报错；带 ink 文档 PATCH 校验通过；PNG 导出不报错。
- 本地 tsc / lint（零警告）/ 全量 vitest 过；新增与相关画布 e2e 过。
- CI 五项（verify、db-test、e2e-test、sw-e2e、collab-e2e）全绿后 squash 合并。
