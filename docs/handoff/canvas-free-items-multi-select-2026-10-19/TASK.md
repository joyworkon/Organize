# 任务：画布自由元素多选与成组操作（canvas-free-items-multi-select-2026-10-19）

## 用户能感受到的变化
在构思画布上，页面外的「自由内容框」（自由文字/图片）终于可以一次选中多个：框选能框住它们、Shift+点击可加选/减选，选中后一起拖动、一起方向键微调、一起删除/复制，跟页面内模块的多选手感一致。

## 现状问题（已查代码）
- `components/canvas/canvas-store.ts` 的 `CanvasSelection` 只有 `{ kind: "free"; itemId }` 单选，自由元素无法多选。
- `components/canvas/use-canvas-pointer.ts` 的框选（marquee）只遍历 `scene.boards` 下的 blocks（`boxesIn`），自由元素完全不会被框中。
- `components/canvas/canvas-free-item.tsx` 的 `onPointerDown` 直接 `select({ kind: "free", itemId })`，Shift 无效；拖动只移动单个元素。
- `canvas-shortcuts.ts` 注释写明 free 无 duplicate 命令；删除/⌘D/方向键微调（PR #467 加的 1/10px）都只作用于单个自由元素。
- 属性栏 `canvas-property-bar.tsx` 只认单个 free。

## 目标行为
1. 新增选择类型 `{ kind: "frees"; itemIds: string[] }`（仅 UI 选择状态，不进文档 JSON）。单个时仍用 `{ kind: "free" }`，保持现有代码路径与 e2e。
2. **框选**：起点在空白画布时，矩形若命中页面内 blocks → 维持现有 blocks 选择逻辑；若只命中自由元素 → 选中这些自由元素（1 个为 free，多个为 frees）。Shift+框选在已有自由元素选择上追加。
3. **Shift+点击自由元素**：加入/移出当前自由元素选择；不按 Shift 点击已选中的某个时保持整组选择（便于直接拖整组）。
4. **成组拖动**：拖任一已选自由元素时整组一起移动；吸附/参考线按整组外接矩形计算（复用 `lib/canvas/snap.ts` 的 `snapFreeItem`/`snapTargetsForItem`，排除组内元素作为目标）；⌥ 关吸附、Esc 取消回原位，与单个时一致。整组移动只产生**一条**撤销记录。
5. **成组键盘操作**：方向键 1px / Shift+方向键 10px 整组微调（一条撤销，可合并连续按键）；Delete/Backspace 整组删除（一条撤销）；⌘D 整组复制（偏移放置，复制后选中新副本，一条撤销）。Esc 清空选择。
6. **视觉**：每个已选元素都显示选中态描边；多选时额外画一个整组外接虚线框（复用现有 `canvas-selection-marquee` 或同类 class/token）；「自由定位」徽标多选时只在外接框显示一次或隐藏，避免重复堆叠。
7. **属性栏**：frees 多选时显示「已选 N 个自由元素」+ 删除/复制按钮（用现有共享 Button）；不支持批量的样式项隐藏或禁用，不要假装能用。
8. 选择失效清理：`canvas-store.ts` 里校验选择是否仍存在的逻辑（约第 304/315/330 行）要支持 frees，过滤掉已不存在的 id。

## 可能要改的文件
`components/canvas/canvas-store.ts`、`use-canvas-pointer.ts`、`canvas-free-item.tsx`、`canvas-viewport.tsx`、`canvas-shortcuts.ts`、`canvas-workspace.tsx`（键盘/选择处理）、`canvas-property-bar.tsx`、`lib/canvas/commands.ts`（如需批量 move/delete/duplicate 自由元素的组合命令，可用现有命令在一个 apply 里组合）、`lib/canvas/snap.ts`（组吸附），以及对应测试。

## 约束
- 只用现有设计 token 和共享组件，不引入新 UI 库。
- 不改画布文档 JSON 结构 / blockId / revision / 保存队列 / CAS / 角色 RPC；不在画布祖先加 transform/contain（viewport 现有 transform 不动）。
- 只读/手机只读（`interactive=false`）下不能多选拖动。
- 保持现有 e2e 选择器（`data-free-item-id`、`.canvas-free-item`、`is-selected` 等）。

## 验收标准
- 单测/组件测试覆盖：框选只命中自由元素 → frees；Shift 点击加减选；成组移动一条撤销且 undo 后全部回原位；成组删除/复制一条撤销；方向键整组微调；选择失效清理。
- 现有画布测试全过；本地 `tsc --noEmit`、lint、`vitest run` 全过。
- PR 描述写清视觉与交互变化；CI 五项（verify / db-test / e2e-test / sw-e2e / collab-e2e）全绿后 squash 合并。
