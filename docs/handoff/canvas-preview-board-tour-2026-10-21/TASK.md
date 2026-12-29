# 任务：构思画布——预览模式按页浏览（适合当前页 + 页码指示）

> 执行 Agent：ZCode GLM-5.3（Codex 额度至约 11:33 AM EDT / 23:33 北京时间才恢复；本任务用 ZCode）
> 难度：中（复用现有 `fitSelection` / `togglePreview`，补键盘与指示条；不改 viewport 算法内核、CAS、文档模型）
> 规划：Organize 接力看护；方向：笔记 / **构思画布** / 日历 UX

仓库：`/Users/k/Documents/ZCode/Organize`。基线：master（刚合并笔记公式编辑 `#503` / `c5cc1ee`，以 `git pull` 后最新为准）。只做下面这一件事，不要扩大范围。

## 当前问题（用户能感受到）

点顶栏「预览」后，画布变成只读、属性栏/添加面板收起，但**多页画布没法当演示用**：

- 没有「下一页 / 上一页」——只能自己拖动画布或滚轮找下一张版面。
- 进入预览时不会自动「适合当前页」，经常还停在编辑时的缩放位置，第一眼看不全一页。
- 屏幕上只有一句「预览模式 · 按 Esc 退出」，不知道现在是第几页、一共几页。
- 快捷键帮助里也没有预览翻页说明。

对比：自由元素已有对齐/图层/连接线等完整交互；预览仍像「只读开关」，不像演示。

## 目标行为

### A. 进入预览时落到一页
1. 用户点「预览」或等价入口进入 `previewMode` 时：
   - 若当前选中页面 / 选中落在某页上的区块或模块 → 选中该 **board**，并 `fitSelection`（与工具栏「适合选区」同一路径）。
   - 若选中自由元素：优先其几何上重叠/最近的版面；找不到则用文档里**第一张**版面。
   - 若无版面：保持现有空画布预览行为，不报错。
2. 退出预览（Esc / 再点预览）不强制改缩放（保持用户退出时的视口即可）。

### B. 预览中翻页
仅在 `previewMode === true` 且焦点不在输入框时生效（`isTypingTarget` / 打开 Dialog 时让位）：
1. **→ / PageDown / Space**：下一张版面（按 `doc.boards` 顺序，循环到第一张）。
2. **← / PageUp / Shift+Space**：上一张版面（循环）。
3. 每次翻页：`select({ kind: "board", boardId })` + `fitSelection`；一次操作、可预期。
4. 只有一张版面时按钮/快捷键可 no-op 或仍 fit 当前页，不要报错。
5. 预览中原有 Esc 退出预览保留；不要让方向键在预览里误触发自由元素微移（预览本就不可编辑，确认守卫正确）。

### C. 页码指示条
在预览模式下显示浮层（建议顶栏下方居中，可替换或扩展现有 `.canvas-preview-hint`）：
- 文案：`第 N / M 页` + 当前页名（空名显示「未命名页面」或「页面 N」与属性栏一致）。
- 左右按钮：上一页 / 下一页（共享 `Button` ghost/icon + lucide，`aria-label` 中文）。
- 仅用现有 token；不引入新 UI 库；不要给 `.canvas-world` / 编辑器祖先加 `transform`/`contain`。
- `role="status"` 或合适的 toolbar；页码变化可 `aria-live="polite"`。

### D. 快捷键说明
`canvas-shortcuts-dialog.tsx` / `canvas-shortcuts.ts` 补预览翻页说明（仅展示文案即可；匹配逻辑可放 workspace 的 keydown，也可收进 `matchCanvasShortcut`——二选一写清并测）。

## 不做
- 不改自动保存 / CAS / revision / 文档 JSON schema。
- 不改命中测试、拖拽、连接线数据模型。
- 不做导出图片、不做真全屏浏览器 Fullscreen API（除非顺手极小改动且不增加范围）。
- 不改手机 `connectionsOnly` 主路径（本任务以桌面预览为主；窄屏若预览按钮可见，翻页应同样可用，但不要为手机重做一套 UI）。

## 建议改动文件
- `apps/web/components/canvas/canvas-workspace.tsx` — 进入预览落页、keydown 翻页、指示条。
- `apps/web/components/canvas/canvas-shortcuts.ts` + `canvas-shortcuts-dialog.tsx` — 文案/匹配（若收进 shortcuts）。
- 可选抽纯函数：`apps/web/lib/canvas/preview-nav.ts`（根据 selection/doc 解析当前 board 索引、上下页 id）+ vitest。
- `apps/web/app/globals.css` — 指示条样式（画布区块内）。
- `apps/web/e2e/canvas-*.spec.ts` 或新建 `canvas-preview.spec.ts` — 进入预览、翻页、适合选区、Esc 退出。
- 单测覆盖：索引循环、无 board、从 block/free 解析所属 board。

## 验收标准
1. 多页画布：预览 → 自动适合某一页；→/←（或 Space）切换页面且每页被适合进视口；指示条显示正确 N/M 与页名。
2. Esc 退出预览；退出后可继续编辑。
3. 本地：`tsc --noEmit`、lint、相关 vitest、相关 playwright e2e 通过。
4. 开 PR；CI 五项（verify、db-test、e2e-test、sw-e2e、collab-e2e）全绿后 squash 合并；不 force push、不直推 master。
5. PR 描述写清用户可感知的预览演示变化；截图（桌面浅/暗）可选但加分。
6. `docs/handoff/.../PROGRESS.md` 只留本地，不提交 handoff。

## 约束（所有接力任务通用）
- 只用现有设计 token 和共享组件。
- 不杀 3000/3200 端口进程；不覆盖 clone。
- 开 PR 后不要再推只改文档/PROGRESS 的提交。
- 合并切回 master 被未提交文件挡住时先 stash 再恢复。
- 额度约 3% 前写 HANDOFF/RESUME-PROMPT。
