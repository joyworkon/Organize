# canvas-free-item-snap-guides-2026-10-19 — 画布自由元素：拖动对齐吸附 + 参考线 + 键盘微调

## 用户能感受到的目标
在构思画布里拖动/调整「自由定位」文本或图片时，靠近其他自由元素或页面（board）的边缘/中线会自动吸附并显示参考线，像 Figma 那样轻松对齐；按住 Alt(⌥) 临时关闭吸附；拖动中按 Esc 取消并回到原位；选中自由元素后直接按方向键就能微调位置（不必先聚焦移动手柄）。

## 现状问题（已查代码，master cca7b1d）
- `apps/web/components/canvas/canvas-free-item.tsx`：`beginDrag/onDragMove/endDrag` 只做 `dx/dy = 指针位移 / zoom`，无任何吸附与参考线；resize 只改宽度（`Math.max(80, …)`），同样无吸附。
- 拖动中无 Esc 取消（只有 pointercancel / lostpointercapture 清空 live）。
- 方向键微调只挂在 `.canvas-free-move` 手柄的 onKeyDown（10px / Shift 40px），选中自由元素本身（`selection.kind === "free"`）按方向键无效；`canvas-workspace.tsx` 的 window keydown（约 L470–535）只处理 Esc/Delete/快捷键。
- 场景数据现成：`lib/canvas/layout.ts` 的 `Scene.boards[]`（x/y/width/height）与 `Scene.freeItems[]`（itemId/x/y/width/height）都是世界坐标，`canvas-viewport.tsx` 已把 `scene` 传给各层，可直接作为吸附目标。

## 目标行为
1. **纯函数** 新建 `apps/web/lib/canvas/snap.ts`（+ `snap.test.ts`）：
   - 输入：移动中矩形 `{x,y,width,height}`、候选目标矩形列表（其他自由元素 + 所有 board，排除自身）、阈值（世界坐标 = `6 / zoom`）、模式 `move | resize`。
   - move：分别在 X 轴比较自身 左/中/右 与目标 左/中/右，Y 轴比较 上/中/下 与目标 上/中/下；各轴取距离最小且 ≤ 阈值的一项，返回修正后的 x/y 与参考线列表 `{axis:"x"|"y", pos, from, to}`（线段覆盖自身与目标的跨度）。
   - resize（仅右边缘改宽度）：只在 X 轴比较自身右边缘与目标 左/中/右；宽度结果仍 ≥ 80。
   - 单测覆盖：左对齐、中线对齐、右对齐、上/下/中对齐、阈值外不吸附、多个候选取最近、resize 右边吸附且不小于 80、排除自身。
2. **canvas-free-item.tsx**：
   - onDragMove 时用 snap 结果修正 live 位置/宽度（`e.altKey` 为真则跳过吸附），把参考线通过回调或 store 局部状态交给视口渲染；endDrag 提交时用同一套吸附后的值（与 live 一致，不能松手跳位）。
   - 拖动中按 Esc：取消本次拖动（释放 capture、清 live 与参考线、不 apply 任何命令）。注意 workspace 的 Esc 会清选区——拖动中的 Esc 应只取消拖动（在自由元素层先处理并 stopPropagation，或给 workspace 加判断），不清空选区。
   - 需要拿到候选目标：从 `canvas-viewport.tsx` 传 `scene`（或预先算好的 targets 数组，排除自身）进 `CanvasFreeItemView`。
3. **参考线渲染**：在 `canvas-viewport.tsx` 世界层（与 `.canvas-selection-marquee` 同层）画细线，新增 `.canvas-snap-guide`（`globals.css`，靠近 L6699）：`position:absolute; pointer-events:none; background: hsl(var(--primary)); z-index: 51;` 线宽 `1px / zoom` 以保证屏幕上恒 1px（用内联 style 或 CSS 变量）。深浅色都用 `--primary` token，不写死颜色。
4. **方向键微调**：`canvas-workspace.tsx` 的 keydown 中，当 `selection.kind === "free"`、非只读/预览、未在编辑（`editingBlockId` 不是该项）、焦点不在 input/textarea/contenteditable、无弹层时：方向键移动 1px，Shift+方向键 10px，调用 `updateFreeItem`（标签「移动自由容器」），preventDefault。原 `.canvas-free-move` 手柄的 10/40 行为改为同一套 1/10 并复用同一 helper（避免两套步长）。不影响模块（block）选区下的方向键（保持现状）。
5. `canvas-shortcuts-dialog.tsx` 的速查面板补两行：「方向键 / ⇧方向键：微调自由元素 1px / 10px」「拖动时按住 ⌥：临时关闭对齐吸附」「拖动时 Esc：取消」。

## 改哪些文件
- 新增 `apps/web/lib/canvas/snap.ts`、`apps/web/lib/canvas/snap.test.ts`
- `apps/web/components/canvas/canvas-free-item.tsx`
- `apps/web/components/canvas/canvas-viewport.tsx`
- `apps/web/components/canvas/canvas-workspace.tsx`
- `apps/web/components/canvas/canvas-shortcuts-dialog.tsx`（若速查文案在 `canvas-shortcuts.ts` 则改那里，并同步其测试）
- `apps/web/app/globals.css`
- 可选：为 free item 拖动/Esc/方向键加组件测试（vitest + testing-library），现有 e2e 选择器不改。

## 约束
- 不改 `CanvasDoc` / freeItems schema、CAS/autosave/history、`relocateBlocks`、`use-canvas-pointer.ts` 的模块拖拽与框选逻辑、`screenToWorld` 坐标换算。
- 不在画布祖先加 transform/contain；不引入新 UI 库；只用现有 token。
- 一次拖动只产生一次 `apply`（一次撤销）。
- 只读/预览/手机只读下不显示参考线、不响应方向键。

## 验收标准
- 拖动自由元素靠近另一自由元素左边/中线/右边或 board 边缘 6 屏幕像素内会吸住并出现主题色参考线，松手位置与吸附一致；离开阈值参考线消失。
- 按住 ⌥ 拖动不吸附；拖动中 Esc 回原位且选区仍在。
- 选中自由元素按方向键 1px、Shift 10px 移动，⌘Z 可撤销；编辑文本时方向键仍是光标移动。
- 速查面板有新条目。
- tsc / lint / vitest 全过；PR 描述写清视觉变化；CI 五项全绿后 squash 合并。
