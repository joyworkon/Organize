# 任务：构思画布——触屏平移/双指缩放 + 小地图导航（canvas-touch-pan-pinch-minimap-2026-10-20）

方向：功能 / 交互手感 / 移动端（Kode 2026-10-19：重点笔记、构思画布、日历；任务要用户能明显感受到）。

## 现状问题（已查代码）
1. **触屏上画布几乎没法看**：`components/canvas/canvas-viewport.tsx` 的平移只认「按住空格拖」或鼠标中键（`beginPan` 里 `!spaceHeld && e.button !== 1` 直接 return）；滚动只走 `wheel`，缩放只走 `wheel+ctrl/meta` 和 Safari 的 `gesture*` 事件。手机/平板上单指拖不动画布，双指捏合也不会缩放画布（只会触发浏览器整页缩放或什么都不发生）。`.canvas-viewport`（globals.css 约 5936 行）没有 `touch-action`。而 `docs/design/page-specs.md` 对 `/canvas/[id]` 移动端的要求是「M 手机只读、缩放/适应/对象详情」。
2. **大画布没有全局导航**：只有右下角 `canvas-zoom` 组（缩小/百分比/放大/100%/适合全部/快捷键），没有小地图。画布内容多、放大后，用户不知道自己在哪、也没法一下跳到远处的版面。

## 目标行为
### A. 触屏平移与双指缩放（pointerType === "touch"）
- 单指在空白处（视口或世界容器本身、不是块/自由元素/把手/按钮/输入框）拖动 → 平移画布；在只读或预览模式（手机默认只读）下，单指拖到块上也平移（因为不可编辑）。可编辑模式下单指按在块/自由元素上仍走原有选中/拖动逻辑，不要误平移。
- 双指 → 以两指中点为锚点缩放（复用 `zoomAt` / `clampZoom`），同时跟随中点平移；第二指落下时取消正在进行的单指平移/框选/拖动（不能留下半截框选或误移动块）。
- 抬手后不产生点击误选（必要时复用 `suppressClick` 思路）。
- 给 `.canvas-viewport` 设置合适的 `touch-action`（如 `none`），保证浏览器不抢手势；但不要影响画布外的页面滚动，也不要影响编辑中的 contentEditable/输入框。
- 可选加分：双击/双触空白处在只读模式下「适合全部」不是必须，别破坏现有可编辑模式下「双击空白建版面」。
- 鼠标/触控板现有行为（空格拖、中键拖、wheel 平移、⌘/ctrl+wheel 缩放、Safari gesture）完全不变。

### B. 小地图（Minimap）
- 在右下角缩放组附近加一个可开关的小地图面板（缩放组里加一个「小地图」切换按钮，用共享 `Button` + lucide 图标；开关状态存 localStorage，默认桌面开、窄屏关）。
- 小地图按画布内容包围盒（版面 boards + 自由元素 freeItems，用 scene 里已有的几何，参考 `zoomToFit` 的 bounds 计算）等比缩略绘制：每个版面画成圆角矩形（可显示标题截断），自由元素画成小块；当前视口画成主色描边的半透明框。
- 点击小地图某处 → 把视口中心移到对应世界坐标；拖动视口框 → 实时平移；不改变缩放。触屏也能用。
- 只用现有设计 token（`hsl(var(--border))`、`--primary`、`--muted`、`--card` 等）和共享组件，样式写在 globals.css 的画布区块，与 `canvas-zoom` 视觉统一（同样的圆角、阴影、背景）。
- 小地图是视口之外的覆盖层：不放进 `.canvas-world`，不给画布/编辑器祖先加 transform/contain。用 `aria-label="画布小地图"`，视口框可键盘聚焦（方向键平移是加分项）。
- 画布为空时小地图不显示（或显示空态），不报错。

## 涉及文件（参考，以实际勘察为准）
- `apps/web/components/canvas/canvas-viewport.tsx`（指针/手势、zoomAt、zoomToFit、worldToScreen/screenToWorld）
- `apps/web/components/canvas/use-canvas-pointer.ts`（触屏下与选中/拖动/框选的冲突处理）
- `apps/web/components/canvas/canvas-workspace.tsx`（缩放组、narrow、readOnly/previewMode、视口 rect）
- 新建 `apps/web/components/canvas/canvas-minimap.tsx`；几何换算抽纯函数到 `apps/web/lib/canvas/minimap.ts`（或 coords.ts）
- 触屏手势状态机建议抽成纯函数/小 hook（如 `lib/canvas/touch-gesture.ts`），便于单测
- `apps/web/app/globals.css` 画布区块
- `canvas-shortcuts-dialog.tsx`：可补一行「触屏：单指拖动平移、双指捏合缩放」说明（可选）

## 约束
- 不改 blockId 规则 / document JSON 结构 / revision / 保存队列 / 角色 RPC / ydoc 保存顺序；视口状态只是 store 的 viewport，不进文档。
- 不引入新 UI 库或手势库；只用现有设计 token 和共享组件。
- 不在编辑器/画布祖先加 transform/contain。
- 保持现有 e2e 选择器（`canvas-viewport` 等 data-testid）；必要时同步改测试。
- 一个 PR 能做完。

## 验收标准
1. 纯函数单测：小地图世界↔小地图坐标换算、视口框计算、点击居中；双指缩放锚点数学（中点不漂移）、单指平移、第二指取消单指手势。
2. 组件/集成测（vitest + testing-library，可用 PointerEvent pointerType=touch 模拟）：只读模式单指拖动改变 viewport.x/y；双指张开 zoom 变大且被 clamp；可编辑模式单指按在块上不平移；小地图点击后 viewport 中心移到目标附近；小地图开关持久化。
3. 现有画布测试、e2e 不回归；本地 `npx tsc --noEmit`、lint、`npx vitest run` 全过。
4. PR 描述先写用户能感受到的变化（手机/平板能拖、能捏合缩放；右下角有小地图可点击跳转），再写技术细节和视觉变化。
5. CI 五项（verify / db-test / e2e-test / sw-e2e / collab-e2e）全绿后 squash 合并。
