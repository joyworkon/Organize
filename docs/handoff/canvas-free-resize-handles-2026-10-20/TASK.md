# 构思画布：自由容器四边/四角缩放手柄 + 多选整组等比缩放

派发：2026-10-20 10:30 PDT（看护）。方向：功能 / 界面统一 / 体验（笔记 · 画布 · 日历轮转，本轮画布）。
前置：master 含 `b38bc18`（#485 代码块工具栏）。

## 现状问题（已勘察）
- `apps/web/components/canvas/canvas-free-item.tsx` 只有**一个右侧宽度手柄** `.canvas-free-resize`（`beginDrag(e, "resize")`，只改 width，x 固定）。不能从左边/角落拉，体验像半成品，和 Figma/Miro/FigJam 的手感差很多。
- 多选自由容器（`selection.kind === "frees"`）时 `canvas-viewport.tsx` ~L484 只画一个 `canvas-free-group` 虚线框（`groupBounds`），**没有任何手柄**，无法整组缩放；只能一个个调宽。
- 拖拽调宽时没有尺寸提示，用户不知道当前宽度。
- `lib/canvas/snap.ts` 的 `snapFreeItem(…, "resize")` 只处理右边缘吸附。
- 自由容器模型 `CanvasFreeItem { x, y, width, zIndex, block }`：**高度由内容计算、不持久化**（model.ts L250）。本任务**不改模型**，只改 x/y/width。

## 目标行为
A. **单个自由容器的缩放手柄**（选中时显示，未选中/只读不显示）
  - 左、右两条边手柄 + 四个角手柄（左上/右上/左下/右下）。
  - 右边/右角：锚定左边，改 width（现有行为）。左边/左角：锚定右边，同时改 x 与 width（右边缘位置不动）。
  - 上/下角：因为高度由内容决定，角手柄语义 = 按对角锚点等比改 width；拖左上/右上角时锚定底边——由于高度随宽度变化，需把 y 调整使**底边位置尽量不跳**（图片按比例算得出新高度；文本高度以 scene 测量为准，做不到精确时退化为锚定顶边并在 PROGRESS 记录取舍）。
  - 宽度下限沿用 `MIN_FREE_ITEM_WIDTH`(80)；从左侧拉到下限时 x 不再继续移动（右边缘保持）。
  - 按住 ⌥/Alt 临时关闭吸附（与移动一致）；按住 Shift 从中心对称缩放（左右同时变，中心 x 不动）。
  - 吸附：左边手柄吸附**左边缘**，右边手柄吸附右边缘，显示现有 snap guides。扩展 `snapFreeItem` 或新增纯函数，补单测。
  - 拖拽中在手柄旁显示一个小尺寸标签（如 `320 px` 宽度，图片可显示 `320 × 180`），用现有 token 样式（参考 snap guide / 缩放百分比标签的现有样式），松手消失。
  - Esc 取消拖拽恢复原状（复用现有 `detachEsc` 机制）。
  - 一次拖拽 = 一步撤销（`store.getState().apply(...)` 一次），撤销/重做正确。
  - 键盘：现有宽度手柄的 ←/→ 调宽保留；左边手柄 ←/→ 改 x+width（锚右）。手柄有 aria-label 和 title。
  - 光标：边手柄 `ew-resize`，角手柄 `nwse-resize`/`nesw-resize`。
B. **多选整组等比缩放**（`selection.kind === "frees"` 且 ≥2 个、都未锁定、可编辑）
  - 在 `canvas-free-group` 组框的四角 + 左右边显示同样风格的手柄。
  - 拖动时以对侧边/对角为锚点，计算缩放比 s = 新组宽 / 原组宽；每个成员 x' = anchorX + (x − anchorX)·s，y 同理（以组框锚点 y），width' = max(MIN, width·s)。Shift = 以组中心缩放；Alt = 关吸附（组缩放可以先只做组外框对其他对象的吸附，或不吸附，取舍写 PROGRESS）。
  - 实时预览（和现有组移动 `onGroupLive` 一样走 live 状态，不在拖拽中写 doc），松手一次 apply（新增或复用批量 `updateFreeItem` 命令），一步撤销。
  - 组内有锁定项时不显示组手柄（或手柄 disabled 并 title 说明），与现有锁定语义一致。
  - 纯函数 `scaleFreeGroup(members, handle, dx, dy, opts)` 放到 `lib/canvas/free-selection.ts` 或新文件 `lib/canvas/free-resize.ts`，补单测（锚点、Shift 中心、下限钳制、比例不为负/翻转时钳制）。
C. **视觉统一**
  - 手柄样式统一：白底/背景 token、1px accent 边框、小方块（角）与细长条（边），尺寸随 zoom 反向缩放保证屏幕上大小恒定（参考现有 board resize 手柄 `.canvas-board-resize` 的做法）。单个和整组共用一套 CSS class。
  - 触屏（`use-canvas-touch`）下手柄命中区域足够大（≥ 24 屏幕 px），不影响已有 pinch/pan。

## 改哪些文件（预期）
- `apps/web/components/canvas/canvas-free-item.tsx`（手柄 + 拖拽逻辑，可抽 hook `use-free-resize.ts`）
- `apps/web/components/canvas/canvas-viewport.tsx`（组框手柄 + 组 live 预览）
- `apps/web/components/canvas/canvas-workspace.tsx`（如需传递组缩放回调/live 状态）
- `apps/web/lib/canvas/snap.ts`、`lib/canvas/free-selection.ts` 或新 `lib/canvas/free-resize.ts`（纯函数 + 单测）
- `apps/web/lib/canvas/commands.ts`（必要时批量更新自由容器 x/y/width 的命令 + 单测）
- `apps/web/app/globals.css`（手柄、尺寸标签样式，只用现有 token）
- `canvas-shortcuts-dialog.tsx`（若快捷键说明里有“调宽”相关，补 Shift/Alt 修饰说明）

## 约束
- 不改 `CanvasFreeItem` / CanvasDoc JSON 结构、schemaVersion、revision、保存队列、autosave；不引入新 UI 库；只用现有设计 token 和共享组件。
- 不在画布/编辑器祖先加 transform/contain。保持现有 e2e 选择器（`.canvas-free-resize`、`.canvas-free-move`、`canvas-free-group` 等）——可以新增 class，旧 class 保留在右边手柄上。
- 只读/分享浏览模式不显示任何缩放手柄。

## 验收标准
1. 选中单个自由文本/图片：出现 6 个手柄；从左边拉，右边缘不动；从右边拉同旧行为；角手柄可用；Shift 中心缩放；Alt 关吸附；Esc 取消；拖拽中显示尺寸标签；一步撤销。
2. 多选 ≥2 个自由容器：组框出现手柄，拖角整组等比缩放（位置与宽度一起变），松手一步撤销/重做；含锁定项时不可组缩放。
3. 新增纯函数单测 + 至少一个组件测试（参考 `canvas-free-multi.test.tsx`）覆盖左边手柄与组缩放。
4. `npx tsc --noEmit`、`npm run lint`、`npx vitest run` 全绿；PR CI 五项（verify / db-test / e2e-test / sw-e2e / collab-e2e）全绿后 squash 合并。
5. PR 描述先写用户能感受到的变化，再写技术细节与视觉变化。
