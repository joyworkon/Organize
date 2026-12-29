# 勘察结论（实现前）

分支：`feat/canvas-free-align-distribute-layers`，基于 `e83846d`（#478）。

## 现状

- `CanvasFreeItem` 有 `x/y/width/zIndex`，高度不入库。`computeScene` 把测好的高度放进 `scene.freeItems[].height`，框选和 `groupBounds` 用的就是这套盒子。
- 多选 `frees` 的属性栏（`canvas-property-bar.tsx`）只有复制、删除，文案写「样式请单独选中后调整」。
- 单选属性栏和自由元素角标的「上移一层 / 下移一层」是 `zIndex ± 1`（下移用 `Math.max(0, z-1)`），不是和紧邻未选中项交换，也没有置于顶层/底层。
- `updateFreeItem` 会带回 `{ kind: "free" }` 焦点。多选移动已经在 `applyMoveFreeItems` 里丢掉焦点，避免多选塌成单选。对齐/图层必须同样只返回 `{ doc }`。
- `zIndex` 校验是整数 `0..10000`。自由元素上限 100。渲染按 `style.zIndex`，同值时 DOM 顺序（数组靠后）在上。
- 右键菜单是自研 `ContextMenu*`，没有子菜单。自由元素菜单只有复制/剪切/粘贴/创建副本/删除。分组用分隔线 + 标题行，不新增菜单库。
- 图标出口是设计系统封装；`lucide-react` 已在依赖里，且有对齐/分布/图层图标。属性栏按钮沿用 `Button`。
- 快捷键表已经较满（方向键微调、⌘D、⌥ 关吸附）。本任务不另加对齐/图层快捷键，避免和浏览器冲突。

## 实现落点

- 纯函数：`lib/canvas/free-align.ts`、`lib/canvas/free-layers.ts`。
- 一次 `apply`：`free-item-actions.ts`。
- 属性栏与右键共用一套操作定义；高度从 workspace 的 `scene.freeItems` 传入，不猜固定高。
- 版面模块多选不动。

## 完成报告

### 用户能感受到的变化

选中两个及以上自由元素后，属性栏和右键菜单可以左对齐、水平居中、右对齐、顶对齐、垂直居中、底对齐。选中三个及以上可以水平或垂直等距分布，选区外接矩形两端不动。单个或多个自由元素可以置于顶层、上移一层、下移一层、置于底层；多选整组相对未选中元素移动，组内顺序不变。每次操作一条撤销，多选不会塌成单选。不足数量时按钮禁用并有中文说明。已经在最上层或最下层时，属性栏对应图层按钮禁用。角标上的 ↑↓ 改为同一套「与紧邻未选项交换」。没有新增快捷键。版面模块多选仍只有删除。

### 改动文件

- `apps/web/lib/canvas/free-align.ts`
- `apps/web/lib/canvas/free-align.test.ts`
- `apps/web/lib/canvas/free-layers.ts`
- `apps/web/lib/canvas/free-layers.test.ts`
- `apps/web/components/canvas/canvas-arrange.tsx`
- `apps/web/components/canvas/canvas-arrange.test.tsx`
- `apps/web/components/canvas/free-item-actions.ts`
- `apps/web/components/canvas/canvas-property-bar.tsx`
- `apps/web/components/canvas/canvas-context-menu.tsx`
- `apps/web/components/canvas/canvas-context-menu.test.tsx`
- `apps/web/components/canvas/canvas-workspace.tsx`
- `apps/web/components/canvas/canvas-free-item.tsx`
- `apps/web/app/globals.css`（只加了 `.canvas-prop-icon-row`）

### 测试

- 新增 25 个用例：对齐 11、图层 8、属性栏 4、右键 2。
- `apps/web`：`npx tsc --noEmit` 通过，`npm run lint` 无警告，`npx vitest run` 为 2884 passed / 2 skipped。
- CI 五项全绿：verify、db-test、e2e-test、sw-e2e、collab-e2e。

### PR 与合并

- PR：https://github.com/joyworkon/Organize/pull/479
- 合并提交：`82e07f867ce0d99945387cf3b0cc57aa06b7fea3`
- 标题：`feat(canvas): align, distribute, and restack selected free items (#479)`
- 已 squash 合并并删除分支。本地 `master` 已 `git pull --ff-only`，与 `origin/master` 一致。
- 本文件只留本地，未提交。

### 遗留

- 没有加对齐/分布/图层快捷键。方向键、⌘D、⌥ 关吸附保持原样。
- 右键里的图层项不知道当前叠放，所以仍可点；顺序没变时操作本身不写撤销。属性栏会把已经在边缘的图层按钮禁用。
- 没有在已登录的真实画布里点过这些按钮。交互由属性栏和右键的组件测试覆盖（点击对齐、分布、置于顶层、一次撤销、禁用项不触发）。
- 版面内模块多选对齐不在本任务范围。
