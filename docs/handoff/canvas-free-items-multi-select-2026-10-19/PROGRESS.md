# 勘察结论（canvas-free-items-multi-select）

分支：`feat/canvas-free-items-multi-select`（从已快进的 master `37429f7` 拉出）。PROGRESS 只留本地，不提交。

## 选择模型

- `CanvasSelection` 今天只有 `{ kind: "free"; itemId }`。页面模块已经有 `block` / `blocks` 两档，自由元素要对齐：1 个仍是 `free`，2 个及以上才是 `frees`。
- 这个类型只活在 zustand。文档 JSON（`CanvasDoc`）、blockId、revision、保存队列、CAS、角色 RPC 都不碰。
- `CanvasFocus` 是内存历史焦点，不是文档。多选要能在一次 undo 后回到整组，所以历史焦点增加 `{ kind: "frees"; itemIds }`，不写入画布文档。
- `selectionExists` / `currentFocus` / `restoreFocus`（约 300–337 行）只认单个 free。删除后整组 id 会残留。需要滤掉不存在的 id：0 个清空，1 个退回 `free`，2 个以上保持 `frees`。
- `select()` 今天不校验。对 free / frees 在写入时同样滤一遍，避免属性栏数到已经不在的元素。block / blocks 的 select 行为不动。
- `activeTargetFromSelection` 对 free 返回 null（不改最近插入落点）。frees 走同一条，不改 `lastActiveTarget`。
- `InsertSelection` 是 `resolveInsertTarget` 的入参，和 `CanvasSelection` 必须兼容。加上 frees 后仍落到 lastActive，不默认创建自由内容。

## 框选与点击

- `use-canvas-pointer.ts` 的 marquee 只用 `boxesIn(scene)` 扫页面内 blocks。空白按下会避开 `.canvas-free-item`。
- 规则：矩形碰到任意 block → 维持现有 blocks 逻辑（Shift 只追加已有 block 选区）。一个 block 都没有、只碰到自由元素 → 1 个 `free`，多个 `frees`。Shift 且当前已是自由元素选区时，把命中项并进这组，而不是改成 block 选区。
- 按下阶段如果 Shift 且当前是自由元素，不能走 `selectIds()`，否则会把自由选区清成空 block 选区。
- `canvas-free-item.tsx` 的 `onPointerDown` 无条件 `select({ kind: "free" })`。改为：Shift 加入/移出；不按 Shift 且点在已选成员上时保持整组（才能直接拖整组）；点未选中的则只选它。Shift 点击不开始拖动。
- `interactive === false`（只读 / 手机 `readOnly={narrow}`）时指针入口本来就直接 return，保持不能多选拖动。

## 拖动、吸附、撤销

- 单个拖动、⌥ 关吸附、Esc 取消回原位、`snapFreeItem` + `snapTargetsForItem` 已经在自由元素里。成组时用成员外接矩形做同一次 `snapFreeItem`，目标排除组内全部 id（扩展 `snapTargetsForItem` 接受多个排除 id，字符串调用不变）。
- 视觉位移放在视口的 `groupLive`，松手用一次 `apply` 组合多次 `updateFreeItem`，不把最后一次命令的 `{ kind: "free" }` 焦点交回去，否则选区会塌成单个。
- 历史是快照式。一次 `apply` = 一条撤销。方向键整组微调用 `coalesceKey`（800ms）合并连续按键；单个自由元素维持现在的「一按一条」，避免改手感。
- 删除组合 `deleteFreeItem`。复制需要新命令 `duplicateFreeItem`（深拷贝、新 id、偏移 24/24、zIndex 递增），再在 `duplicateCanvasSelection` 里收成一次事务。复制后选中新副本。页面选区仍然没有复制命令。

## 视觉与属性栏

- 每个已选项保留 `is-selected` 描边和 `data-free-item-id` / `.canvas-free-item`。
- 多选时每个元素不再重复「自由定位」徽标、移动柄、宽度柄、层级按钮；外接框复用 `.canvas-selection-marquee`，加虚线修饰，徽标只在外接框上出现一次。
- 属性栏 frees：标题「已选 N 个自由元素」，共享 Button 做删除/复制。字号、颜色、比例、移入区块这些不能批量的控件直接不渲染。
- 视口上已有的 `transform` 不动，不在画布祖先加新的 transform / contain。

## 测试落点

- 纯函数：框选命中判定、Shift 点击、组外接矩形吸附。
- store：失效 id 过滤、成组移动/删除/复制一次 undo 后位置与选区一起回来、方向键 coalesce。
- 组件：属性栏文案与按钮、视口多选描边与外接框、Shift 点击加减选、只命中自由元素的框选。

## 完成报告

### 用户能感受到的变化

页面外的自由文字和图片可以一次选中多个。空白处框选只套住自由元素时会选中它们；框里有页面模块时仍按原来的模块框选。Shift+点击可以加选或减选。拖动已选中的一个，整组一起移动，吸附按整组外接矩形计算，按住 ⌥ 关闭吸附，Esc 回到原位。方向键移动 1px，Shift+方向键移动 10px，连续按键合并成一步撤销。Delete / Backspace 整组删除，⌘D 整组复制并选中副本，各自也只产生一步撤销。每个已选项保留选中描边；多个时再画一个虚线外接框，「自由定位」只出现一次。属性栏显示「已选 N 个自由元素」和复制、删除，不能批量改的样式不出现。只读和手机只读下不能多选或拖动。

### 改动文件

21 个文件，合并提交 `8958081a39aa7bacfad3321d350ef930a3ddd37a`。

- 选区与历史：`canvas-store.ts`、`model.ts`（`CanvasFocus` 增加 frees，不进文档 JSON）
- 框选与拖动：`use-canvas-pointer.ts`、`canvas-free-item.tsx`、`canvas-viewport.tsx`、`globals.css`
- 命令：`free-selection.ts`、`free-item-actions.ts`、`commands.ts`、`snap.ts`、`canvas-shortcuts.ts`、`canvas-workspace.tsx`、`canvas-property-bar.tsx`、`canvas-shortcuts-dialog.tsx`、`insert-target.ts`
- 测试：`free-selection.test.ts`、`canvas-free-multi.test.tsx`、`canvas-store.test.ts`、`canvas-shortcuts.test.ts`、`snap.test.ts`、`insert-target.test.ts`

### 测试

新增 24 个用例：纯函数 8、组件交互 8、store 6、快捷键成组复制 1、多 id 吸附排除 1。`insert-target` 在原有自由容器用例上补了 frees 仍走 lastActive 的断言。

本地 `apps/web`：`npx tsc --noEmit` 通过，`npm run lint` 无警告，`npx vitest run` 为 2713 passed / 2 skipped。

### PR

- PR：https://github.com/joyworkon/Organize/pull/470
- 合并方式：squash
- 合并提交：`8958081a39aa7bacfad3321d350ef930a3ddd37a`（`feat(canvas): multi-select free items outside pages (#470)`）
- CI：verify、db-test、e2e-test、sw-e2e、collab-e2e 全绿后合并。本地已切回 master 并快进到该提交。

### 遗留

- 没有在登录后的真实浏览器里走一遍画布。框选、Shift 点击、成组拖动、虚线外框和属性栏是 jsdom 组件测试覆盖的。
- ⌘A 全选仍然只选页面内模块。
- 多选属性栏不提供批量样式；要改字号、颜色或比例，需要单独选中一个元素。
- 复制时如果自由元素已经到 100 个上限，放不下的成员会被跳过，已经复制出来的仍算同一次撤销。
- 单个自由元素的方向键仍是按一次一条撤销；只有成组微调会在 800ms 内合并。
- 本文件只留在本地，没有提交。
