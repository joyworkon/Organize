# 任务：构思画布——页面大纲操作齐全 + 复制页面 + 适合选区（canvas-page-outline-duplicate-fit-2026-10-20）

方向：功能 / 交互手感（Kode 2026-10-19：重点笔记、构思画布、日历；任务要用户能明显感受到）。接在自由元素对齐/图层（#479）与触屏/小地图（#476）之后：大纲里**区块**已有改名/上下移/复制/删除，**页面**行却只能点选定位；整页无法一键复制；缩放只有「适合全部」，选中某个页面/区块/自由元素后不能框住它。

## 现状问题（已查代码）
1. **大纲页面行残缺**：`canvas-outline-panel.tsx` 的 `RegionRow` 有双击/铅笔改名、上移/下移/复制/删除；`is-board` 行只有单击 `select` + `onReveal`（且 reveal 只平移、不改缩放），不能改名、复制、删除。
2. **没有 `duplicateBoard`**：`commands.ts` 有 `duplicateRegion` / `duplicateBlock` / `duplicateFreeItem`，剪贴板对 `selection.kind === "board"` 直接 `return null`。用户要复用整页版式只能手建。版面悬停条（`canvas-board.tsx`）只有拖动 + 删除；属性栏有改名/删页，没有「复制页面」。
3. **只能适合全部**：`zoomToFit` + 工具栏「适合全部」（Shift+1）用 `sceneBounds` 框住所有版面与自由元素。选中单个页面、区块或多选自由元素时，没有「适合选区」；大纲定位大画布时经常缩得太远或仍看不到细节。

## 目标行为
### A. `duplicateBoard` 命令
- 深拷贝整页：所有 region/section/column/block 换新 id（复用或抽出与 `cloneRegionWithNewIds` 同级的 `cloneBoardWithNewIds`）。
- 落位：默认相对原页偏移（建议 `x + board.width + 80`，同 y；若与已有包围盒严重重叠，可再沿用 `pickAutoPlacePosition` 思路微调，但优先简单可预期偏移）。
- 名称：原名非空则 `原名 + 「 副本」`（已以「 副本」结尾可再加或加数字，选一种写清并测）；空名保持空，由 UI 显示「页面 N」。
- `focus` 指向新页面（`{ kind: "board", boardId }`）；一次 `apply` 一条撤销。
- 尊重 `CANVAS_LIMITS`（若有 maxBoards）；触顶时拒绝并有可读原因（与现有粘贴上限文案风格一致即可）。

### B. 大纲页面行与区块行对齐
对每个 board 行提供（只读/预览模式隐藏写操作，与区块行一致）：
1. **单击**：选中页面 + `onReveal`（保持现有平移定位）。
2. **双击名称或铅笔**：就地重命名（`renameBoard`），Enter 提交 / Esc 取消；空串按现有 `renameBoard` 归一。
3. **复制**：调用 `duplicateBoard`，选中并 reveal 新页。
4. **删除**：`showConfirm`（`@/components/ui/prompt-dialog`）确认后再 `deleteBoard`；不要用原生 `confirm`。文案说明会删掉该页全部区块。
5. 按钮用现有 `Button` ghost/icon + lucide，`aria-label`/`title` 中文（「重命名页面…」「复制页面…」「删除页面…」）。
6. **不必**做页面「上移/下移」列表排序（页面是自由坐标，不是区块那种有序列表）；不要假装改 outline 顺序。

### C. 版面悬停条 + 属性栏入口
1. `canvas-board.tsx` 悬停操作条：在删除旁加「复制页面」（`duplicateBoard`）；可选：名称徽章点击进入改名（若成本高可只靠大纲/属性栏改名，但复制按钮必须有）。
2. `canvas-property-bar.tsx` 页面分支：在「删除页面」旁加「复制页面」。
3. 右键菜单（可选加分）：选中 `board` 时增加「复制页面」；没有把握就别改菜单模型。

### D. 适合选区
1. 纯函数/帮助：`boundsForSelection(scene, selection, doc?) → {x,y,width,height} | null`（或等价）。覆盖：
   - `board`：该版面 scene 盒；
   - `region`：该区块 scene 盒；
   - `block` / `blocks`：模块外接（若 scene 已有 block 几何则用；没有则退到所属 region/board，并在 PROGRESS 写明）；
   - `free` / `frees`：自由元素盒（高度用 scene 已测值，与对齐任务一致）。
2. `zoomToFitBounds(bounds, setViewport, rect)`：与现有 `zoomToFit` 相同边距/上限逻辑（含 `clampZoom`、不超过 100% 的现有策略可保持），但只框给定 bounds；空 bounds 时 no-op 或退回适合全部（二选一写清）。
3. UI：缩放组在「适合全部」旁加「适合选区」按钮（无选区或算不出 bounds 时 disabled + title 说明）；快捷键建议 **Shift+2**（写入 `canvas-shortcuts.ts` + 快捷键说明对话框）。`⌘0` / `=` / `-` / Shift+1 行为不变。
4. 大纲：**双击**页面行（非改名态）或单独「适合」控件 → 选中该页并 **zoom fit** 到该页（比单击更近）。区块行双击若已用于改名则保持改名；可为区块增加「适合此区块」小按钮（可选，页面双击 fit 是必须）。

### E. 不要做的
- 不改 document schema / blockId 规则 / revision / 保存队列 / 角色 RPC / ydoc。
- 不引入新 UI 库；不在画布祖先加 transform/contain。
- 不做页面列表拖拽排序、不做连线/箭头、不改自由元素对齐/图层（已有）。
- 不扩展剪贴板「复制整页到系统剪贴板」——本任务的复制是文档内 `duplicateBoard`。

## 涉及文件（参考，以实际勘察为准）
- `apps/web/lib/canvas/commands.ts`（`duplicateBoard` + clone 辅助）、单测 `commands.test.ts`
- `apps/web/lib/canvas/layout.ts` 或新建 `selection-bounds.ts`（选区包围盒）
- `apps/web/components/canvas/canvas-viewport.tsx`（`zoomToFitBounds`）
- `canvas-outline-panel.tsx`、`canvas-board.tsx`、`canvas-property-bar.tsx`、`canvas-workspace.tsx`、`canvas-shortcuts.ts` / `canvas-shortcuts-dialog.tsx`
- 必要 CSS：仅当大纲按钮组需要与区块行对齐时改 `globals.css` 少量
- 单测：duplicateBoard（id 全新、偏移、撤销、上限）；boundsForSelection；zoom fit 选区；大纲/属性轻量组件测可选

## 约束
- 不 force push、不直推 master；CI 五项全绿后 squash 合并。
- 不杀 3000/3200 端口；不覆盖 clone。
- 开 PR 后不要再推只改文档/PROGRESS 的提交；PROGRESS.md 只留本地。
- 保持现有 e2e 选择器；必要时同步改测试。
- 只用现有设计 token 与共享组件；删除确认用 `showConfirm`。
- 一个 PR 能做完。

## 验收标准
1. 大纲页面行可改名、复制、删除（删除经 showConfirm）；复制后出现偏移的新页且所有内部 id 与源不同；⌘Z 一次撤销整页复制。
2. 版面悬停条与页面属性栏都能复制页面。
3. 选中页面/区块/自由元素（含多选 frees）后，「适合选区」或 Shift+2 将视口框住该选区；无选区时按钮禁用；适合全部仍可用。
4. 大纲双击页面行会选中并适合该页（比单击更近）。
5. 本地 `npx tsc --noEmit`、`npm run lint`、`npx vitest run` 全过；CI 五项全绿后合并。
6. PR 描述先写用户能感受到的变化，再写技术细节与视觉变化。
