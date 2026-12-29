# 勘察（2026-10-20）

分支 `feat/canvas-touch-pan-pinch-minimap`，基于 `2c56061`（#475）。

## 平移 / 缩放现状

- `canvas-viewport.tsx`：`beginPan` 在 `!spaceHeld && e.button !== 1` 时直接返回。滚轮平移、⌘/ctrl+滚轮 `zoomAt`、Safari `gesture*` 都在视口的原生监听里。
- `zoomAt` 用指针下的世界坐标做锚点，再 `clampZoom`（0.1–4）。`zoomToFit` 用 `sceneBounds`。
- `use-canvas-pointer.ts`：可编辑时空白处框选、模块上拖动；`closest(button, input, textarea, contenteditable, 把手, 自由元素)` 让出。`suppressClick` 在拖动后吞掉下一次 click。只读时 `interactive === false`，这个 hook 整段不接手。
- 自由元素 / 版面 / 列宽拖动各自 `setPointerCapture`，`lostpointercapture` 走取消，不提交。
- `.canvas-viewport` 在 `globals.css` 约 6695 行已经有 `touch-action: none`（5936 行那条没有）。页面其它区域没有这条，画布外滚动不受影响。编辑中的 `input` / `textarea` 还没单独放开 `touch-action`。
- 手机由 `canvas/[id]/page.tsx` 把 `readOnly={narrow}` 传进工作区，`interactive = !readOnly && !previewMode`。

## 小地图

- 右下角只有 `.canvas-zoom`（缩小 / 百分比 / 放大 / 100% / 适合全部 / 桌面快捷键）。没有小地图，也没有现成开关持久化。
- 版面几何在 `scene.boards`（含 `boardId/x/y/width/height`），自由元素在 `scene.freeItems`。页面名是 `doc.boards[].name`（可选）。
- `sceneBounds` 已包含版面和自由元素，空场景返回 `null`。
- 视口壳是 `.canvas-shell`（`shellRef`），缩放条是画布页的绝对定位兄弟，不在 `.canvas-world` 里。
- 仓库没有 Testing Library，组件测试用 vitest + jsdom + `react-dom/client`（见 `canvas-free-multi.test.tsx`）。图标：缩放组里的快捷键按钮已经直接用 `lucide-react`。

## 打算

- 纯函数：`lib/canvas/touch-gesture.ts`、`lib/canvas/minimap.ts`。
- 触屏接在视口捕获阶段：空白单指平移；只读时内容上也可以平移；第二指取消框选/模块拖动/自由元素与版面拖动，再捏合。
- 小地图放在缩放条上方的覆盖层，开关进 localStorage，默认桌面开、窄屏关。

## 完成报告

已 squash 合并。PR [#476](https://github.com/joyworkon/Organize/pull/476)，合并提交 `7bde43c`（`feat(canvas): pan and pinch on touch, and add a minimap`）。master 已 fast-forward 到该提交。五项 CI 全绿：verify、db-test、e2e-test、sw-e2e、collab-e2e。

### 用户能感受到的变化

- 手机和平板上，单指可以拖动画布。只读或预览时，按在版面上也是在拖画布。可编辑时，单指按在模块或自由元素上仍是选中和拖动。
- 双指捏合会缩放，范围仍是 10%–400%，两指中点下的内容不跳。第二指落下会取消还没松手的框选或拖动，不会留下半截移动。
- 右下角缩放条旁多了一张小地图。点空白处，视口中心跳到那里；拖视口框则跟着平移。缩放不变。桌面默认打开，窄屏默认关闭，开关记在本机。空画布显示「画布是空的」。
- 鼠标、触控板和双击空白建版面保持原样。正在编辑的输入框可以照常滚动和选择。

### 改动文件

- `apps/web/lib/canvas/touch-gesture.ts`、`touch-gesture.test.ts`
- `apps/web/lib/canvas/minimap.ts`、`minimap.test.ts`
- `apps/web/components/canvas/use-canvas-touch.ts`
- `apps/web/components/canvas/canvas-minimap.tsx`、`canvas-minimap.test.tsx`、`canvas-touch.test.tsx`
- `apps/web/components/canvas/canvas-viewport.tsx`、`use-canvas-pointer.ts`、`canvas-workspace.tsx`、`canvas-shortcuts-dialog.tsx`
- `apps/web/app/globals.css`

### 测试

本地 `npx tsc --noEmit`、`npm run lint` 通过。`npx vitest run`：2823 passed，2 skipped。其中本次新增 23 项（手势纯函数 7、小地图纯函数 4、触屏组件 7、小地图组件 5）。

### 遗留

- 只读模式下的双击/双触「适合全部」没有做。
- 窄屏上小地图的默认值在首帧之后才从 localStorage / 窄屏标志读出，可能闪一帧再关掉。
- 本文件只留在本地，没有提交。
