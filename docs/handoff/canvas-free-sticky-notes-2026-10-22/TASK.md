# 构思画布：自由便签（色底自由文本 + 一键添加）

方向：功能 / 用户体验（构思画布）。一个 PR 做完。轮次：画布（上一任务 notes-paste-url-embed #509 → `abae4f8a`）。

## 现状问题（已在 master `abae4f8a` 勘察确认）

白板类产品（FigJam / Miro）里「便签」是最常见的构思入口。Organize 画布其实**已经能渲染色底自由文本**，但用户摸不到：

1. `canvas-free-item.tsx` 已读 `block.style?.background` → `var(--cv-bg-${key})`，`CANVAS_BG_KEYS`（gray/blue/green/yellow/red/purple）与 CSS token 齐全。
2. **版面内文本块**属性栏有「模块背景」色板（`canvas-property-bar.tsx` ≈ L922），自由文本属性栏却只有角色/字号/对齐/加粗/文字色 + 圆角——**没有背景色板**。用户无法把自由文本变成彩色便签。
3. 左侧「自由放置」只有「自由文本」「自由图片」（`canvas-add-panel.tsx`），没有「便签」一键入口；`createFreeText` 新建的是透明/卡片底空正文，不像便签。
4. 规格 `docs/idea-canvas-plan.md` 增量列过「形状和连线」——连线已由 #498 交付；本任务用**既有 text freeItem + background** 交付便签体验，**不新增 shape 块类型、不改 schemaVersion / document JSON 结构**。

不要重做：canvas-outline-page-reorder（#507）、canvas-preview-board-tour（#504）、canvas-detach-block-to-free（#501）、canvas-connectors（#498）、canvas-link-card-embed（#495）、canvas-free-align-distribute-layers、canvas-free-resize-handles、canvas-clipboard-context-menu、自由文本本身的拖动/吸附/缩放。

## 目标行为（用户能感受到的）

1. **添加面板 → 自由放置 →「便签」**：
   - 在当前视口中心新建一个自由文本容器；
   - 默认：`role: "body"`、空文案、`style.background: "yellow"`、`style.radius: 8`（或 12，与现有圆角控件一致）、宽度约 200–220；
   - 创建后自动选中并进入编辑（与「自由文本」一致）；
   - 使用现有 `StickyNote` 图标（`@/components/icons`），`aria-label="新建便签"`。
2. **自由文本属性栏补「背景」色板**：与版面模块同一套 `SwatchRow` + `CANVAS_BG_KEYS`（含空=清除色底，回到默认 card 底）；改背景一次 `apply` 可撤销。
3. **已有自由文本**：用户可随时把任意自由文本染成便签色，或把便签清回无色底；圆角控件继续可用。
4. **视觉**：色底用现有 `--cv-bg-*` token，不新加调色板；不改命中/拖动/缩放/连接端口行为；预览/只读不显示添加入口（现有 `interactive` 守卫）。
5. **不触发 / 不做**：新块类型、groupId、锁定、PNG 导出、形状（rect/ellipse）、改 connectors / boards / revision / CAS / ydoc 保存顺序；不在画布祖先加 `transform`/`contain`；不新增 npm 依赖。

## 建议改动面

- `apps/web/lib/canvas/commands.ts`：新增 `createFreeSticky(doc, { x, y, width?, background? }, newId?)`（内部复用 `createTextBlock` + 写入 `style.background`/`radius`；默认 yellow/8/宽≈200）；可让 `createFreeText` 保持不变。
- `apps/web/components/canvas/canvas-add-panel.tsx`：自由放置组加「便签」按钮；props 增加 `onAddFreeSticky`。
- `apps/web/components/canvas/canvas-workspace.tsx`：`addFreeSticky` 回调（`worldCenterNow` + `apply("新建便签", createFreeSticky)` + `startEdit`），传入 AddPanel。
- `apps/web/components/canvas/canvas-property-bar.tsx`：自由文本分支在文字色之后加背景 `SwatchRow`（`updateFreeItemBlock(..., { style: { background: key || null } })`）。
- 可选小抛光：有背景时 `aria-label` 可为「自由便签」；空态 placeholder 仍用「输入正文…」即可。
- 测试：
  - `commands.test.ts`：`createFreeSticky` 写入 yellow + radius、focus 为 free、可撤销；自定义 background 覆盖。
  - 属性栏/面板相关轻量测（若已有 property-bar 测则补一条背景写入）；不必上重 e2e，有现成 canvas free 流程可顺手加也可。
- 保持 e2e 选择器：`data-free-item-id`、添加面板 `aria-label`；新按钮用稳定 `aria-label="新建便签"`。

## 界面约束

- 只用现有设计 token 与共享 `Button` / 已有 `SwatchRow` / `StickyNote` 图标。
- 不重建编辑器实例；不改 blockId 生成策略以外的 ID 语义；自由元素仍是 `CanvasFreeItem` + `text` block。
- 移动端窄屏：添加面板折叠组内多一个按钮即可；属性栏色板与现有色板同宽。

## 验收标准

- 点「便签」→ 视口中心出现黄色圆角自由文本并进入编辑；⌘Z 一次撤销整张便签。
- 选中普通自由文本 → 属性栏改背景为 blue/green 等 → 容器色底立刻变；清空色底回到默认 card 外观。
- 预览/只读无「便签」入口；拖动/缩放/连接线/移入区块不回归。
- 本地 tsc / lint（零警告）/ 相关 vitest 全过；相关 e2e 不挂。
- CI 五项（verify、db-test、e2e-test、sw-e2e、collab-e2e）全绿后 squash 合并。
