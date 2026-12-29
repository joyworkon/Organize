# 构思画布：导出页面为 PNG — 执行进度（本地文件，不提交）

分支 `feat/canvas-board-png-export`，基线 master `609c26e`（#515）。
执行模型：ZCode GLM-5.3。任务书：同目录 TASK.md。

## 设计决策

1. **零新依赖（未引入 html-to-image）**：走「离屏 React 静态层 + SVG foreignObject +
   canvas.drawImage + toBlob('image/png') + `<a download>`」。
   - 导出层不用 DOM 克隆现网编辑树，而是把 `CanvasBoardView` / `CanvasFreeItemView` /
     `CanvasConnectorLayer` 以 `interactive=false`（静态/预览形态）重渲染进
     `position:fixed; left:-10000px` 的门户：天然无选区框/加号/手柄/端口等 chrome，
     与预览外观一致（区块名显示为标题文本）。
   - 离屏层世界坐标平移用离屏 shift 包裹（不动线上画布祖先，不加 transform/contain）。
2. **CSS 进 foreignObject**：序列化 `document.styleSheets`（同源；跨域 sheet 跳过），
   跳过 `@import`；`@font-face` 单独处理——只保留导出字体栈（MiSans VF）中、
   unicode-range 与导出文本相交的子集（MiSans 共 57 个子集文件 4.4MB，全内联不可接受），
   fetch 转 data URI（单个 3s 超时，失败跳过该 face 回退系统字体）。
   主题变量靠 `:root`/`.dark`（svg 根加 class="dark" + 克隆根加 class）继承。
3. **图片**：等 `<img>` complete（总计 ≤3s）；克隆后逐张 fetch 内联为 data URI
   （blob:/同源/storage/均可行）；跨域或失败 → 清 src 并画中性占位底，不阻塞导出。
4. **导出成员（规格 §3.5）**：`membersForBoardExport(doc, scene, boardId)` 纯函数——
   board 包围盒 + 相交（含压边）freeItems + 两端都在集合内的 connectors。
   几何全部来自 computeScene 场景（freeItemHeight），与 minimap/fit 同源。
5. **画质**：`exportPixelRatio(devicePixelRatio)` 夹 1–2；背景填充当前主题
   `--background` 计算色（页面自身有 --cv-bg/card 背景由 CSS 原样带出）；透明棋盘不出现。
6. **入口**：①页面属性栏主按钮（aria-label="导出页面为 PNG"，Download 图标，导出中
   disabled +「正在导出…」）；②大纲页面行 icon-only+title；③版面把手区（加分项，已加）；
   ④预览模式翻页指示条导出当前页；⑤页面级 readOnly（当前无路由传入，预留给分享链接）
   顶栏导出第一页。connectionsOnly（手机）经预览入口导出。
7. **失败反馈**：编排全程 throw 中文 Error，工作区 catch 后 destructive toast；
   成功 toast「已导出 PNG」；无页面/画布为空/光栅化失败均有明确文案。
8. **不动**：schemaVersion、document JSON、revision、CAS、保存队列、角色 RPC、ydoc 顺序。
   导出是纯只读副作用；不改 blockId 策略。

## 文件清单

- `apps/web/lib/canvas/board-export.ts`（纯函数）+ `board-export.test.ts`
- `apps/web/components/canvas/canvas-board-export.tsx`（静态导出层 + 光栅化编排 + 下载）
- `apps/web/components/canvas/canvas-board-export.test.tsx`（jsdom：成员过滤经渲染层验证）
- `canvas-property-bar.tsx` / `canvas-outline-panel.tsx` / `canvas-add-panel.tsx` /
  `canvas-board.tsx` / `canvas-viewport.tsx` / `canvas-workspace.tsx`（入口接线）
- `apps/web/app/globals.css`（3 个离屏导出 class，极少量）
- `apps/web/e2e/canvas-board-export.spec.ts`

## 进度

- [x] 阅读：TASK/AGENTS/DESIGN/ui-change-guide/idea-canvas-plan(§3.5/§5/§7)/usage/全部相关源码
- [x] 纯函数 + 单测
- [x] 导出编排（字体/图片等待、CSS 序列化、字体子集、foreignObject、下载）
- [x] 三处入口 + 预览翻页指示条 + readOnly 顶栏
- [x] 组件层测试（jsdom）
- [x] e2e（download 事件断言 + 1440 视口）+ 既有画布 e2e 回归（81）+ visual-canvas（5）
- [x] tsc / lint / vitest（3640 过）
- [x] PR #516 已合并（squash → master `c7d94ca`），CI 五项全绿，远程分支已删，已切回 master

## 实测关键坑（供后续任务参考）

1. **Chromium 对 blob: URL 的 foreignObject SVG 判定污染 canvas**：`canvas.toBlob`
   抛 `SecurityError: Tainted canvases may not be exported`（连最小纯文本 SVG 都会）。
   改用 `data:image/svg+xml;base64,...`（分块转 base64 防栈溢出）后 canvas 干净，
   已实测 699KB CSS 内嵌的 SVG 也能正常光栅化。已写入代码注释。
2. MiSans 57 个子集按 unicode-range 与导出文本求交后通常只内联 1–3 个（本次
   导出验收约 100–200KB/子集），总 SVG ~700KB，data URL 无尺寸问题。

## 备注 / 已知边界

- embed(kind=embed) 的 sandbox iframe 在 SVG-as-image 中不渲染（同 html-to-image 的
  既有限制）；link-card 封面为跨域图时按失败占位处理。
- 页面级 readOnly 无既有路由传入；入口预留（顶栏导出第一页）。
- CSS 全量序列化含 Tailwind 输出（~百 KB 级），只在导出瞬间进行，无缓存必要。
