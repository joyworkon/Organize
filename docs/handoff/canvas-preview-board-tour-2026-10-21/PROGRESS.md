# PROGRESS — 构思画布预览按页演示（canvas-preview-board-tour）

- 2026-10-21 ~09:10 EDT / 21:10 北京时间：notes-math-equation-editor（#503 → c5cc1ee）已合并；Codex 撞 usage limit（约 11:33 AM EDT 恢复），本任务改派 ZCode GLM-5.3。
- 基线 master：`c5cc1ee`。
- 范围：预览模式按页浏览 + 适合当前页 + 页码指示条。

- 2026-10-21 09:10 EDT：已启动 ZCode GLM-5.3 PID 63863，日志 /tmp/zcode-canvas-preview-board-tour.log；分支待建 feat/canvas-preview-board-tour。

## 用户能感受到的变化

- 进入预览自动落到归属页面并「适合」该页（与工具栏「适合选区」同一路径），第一眼看全一页。
- 预览中 → / PageDown / Space 下一页，← / PageUp / Shift+Space 上一页，按页面顺序循环；每页自动适合。指示条「上一页/下一页」按钮同样可用。
- 顶栏下方居中的指示条显示「第 N / M 页 · 页名」（空名「未命名页面」）+ Esc 退出提示；页码 aria-live 播报。
- Esc 退出预览可继续编辑，退出不改视口缩放；无页面画布保持原空画布提示，不报错。
- 快捷键面板补「预览下一页 / 预览上一页」说明。

## 改动摘要

- 分支 `feat/canvas-preview-board-tour`，提交 a5221bc；**PR https://github.com/joyworkon/Organize/pull/504**。
- **已 squash 合并：master@`8558abe`**（2026-10-21，特性分支本地与远程均已删除，已切回 master 拉最新）。
- 新增 `apps/web/lib/canvas/preview-nav.ts`：`resolvePreviewBoardId`（选区→落页；自由元素/连接线按重叠面积最大、其次中心距离归属）、`stepPreviewBoardId`（顺序循环，单页自返，失效 current 按方向取端点）、`previewPageStep`（按键匹配，修饰键组合让位）。
- 新增 `apps/web/lib/canvas/preview-nav.test.ts`（8 用例：循环/无 board/block/free/connector 归属/按键）。
- `canvas-workspace.tsx`：
  - 订阅 previewMode 边沿：进入时用 prev.selection（togglePreview 清空选区前的快照）解析落页 → select board + fitSelection；退出时 select(null) 保持原语义、不动视口。
  - keydown previewMode 分支：翻页键 preventDefault + gotoPreviewPage（输入焦点 isTypingTarget / hasOpenDialog 让位）；匹配放 workspace keydown，不进 matchCanvasShortcut。
  - 指示条 `data-testid="canvas-preview-pager"`，从 previewBoardId state 派生（与 Control+A 全选等选区变化解耦），无版面回退原 `.canvas-preview-hint` 文案。
- `canvas-shortcuts-dialog.tsx` 补两行翻页说明；`globals.css` 加 `.canvas-preview-pager` 系列样式（仅现有 token）。
- 新增 `e2e/canvas-preview.spec.ts` 3 用例（落页适合+循环翻页联动指示条、选中模块落所属页+退出不改视口、无页面不报错）。

不改：CAS/自动保存、文档 JSON schema、命中测试、连接线模型、手机 connectionsOnly 主路径。

## 验证结果

本地：
- `tsc --noEmit` ✓；`pnpm lint` ✓。
- vitest：`components/canvas` 153 + `lib/canvas` 404（含新增 8）全绿 ✓。
- playwright（mock 构建，3100）：canvas 全套 74 用例全绿（含新 3 用例）✓。
- 踩坑记录：e2e 里单击 block 只选中不进编辑态，随后按 Escape 会清空选区导致落回第一页——改为点击后直接进预览并断言 `.is-selected`。

CI（PR #504，run 39610262574）五项全绿：verify 3m34s、db-test 2m39s、e2e-test 11m14s、sw-e2e 4m21s、collab-e2e 11m24s。

## 遗留

- 无阻塞遗留。真机浅/暗截图未附 PR（可选加分项）。
- 多选自由元素归属采用「按页面聚合重叠面积」语义（整体盖得多的页）；若后续希望改为「以主选元素为准」可在 `resolvePreviewBoardId` 一处调整。
