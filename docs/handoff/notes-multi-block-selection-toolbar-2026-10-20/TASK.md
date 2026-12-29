# 任务：笔记多选块工具栏动作包（notes-multi-block-selection-toolbar-2026-10-20）

> 执行 Agent：Codex（ChatGPT App CLI 0.163，模型 **gpt-6.1-sol**）
> 难度：中高（多选位置批处理 + 转换/颜色/上下移/包裹；保持多选高亮与一次撤销）
> 规划：Organize 接力看护；方向：**笔记** UX（Kode 2026-10-19：笔记/画布/日历；用户可感知的块操作）

仓库：`/Users/k/Documents/ZCode/Organize`。基线：master（刚合并 `#482` / `5cea1e1`，以 `git pull` 后最新 master 为准）。只做下面这一件事，不要扩大范围。

## 当前问题（用户能感受到）

笔记正文已支持框选多块（`BlockMultiSelect` + sticky `BlockMultiSelectBar`），但多选后工具栏**几乎没用**：

- 现状只有三颗按钮：**创建副本 / 删除 / 取消**（`block-multi-select-bar.tsx` 仅约 25 行）。
- 单块左侧菜单（`block-action-menu.tsx`）已有：转换成、颜色（文字+背景）、上移/下移、拷贝链接、评论等。
- 用户框选几个段落后，想批量改成标题/列表、统一背景色、整组上移、或包进标注/折叠，只能一块块点手柄——与 Notion 式多选期望差距明显。

代码锚点（实盘）：

- `apps/web/components/editor/block-multi-select-bar.tsx` — 仅 duplicate/delete/cancel
- `apps/web/components/editor/extensions/block-multi-select.ts` — 选中位置 Set、删除、Esc；框选后文档/选区变化会清空
- `apps/web/components/editor/block-action-menu.tsx` — 单块：`TEXT_COLORS` / `BACKGROUNDS` / `TEXT_TRANSFORMABLE_TYPES` / `moveBlock` / `replaceBlock` 调用
- `apps/web/components/editor/block-commands.ts` — `BLOCK_COMMANDS`（`canTransform`）、`replaceBlock`、`buildBlockReplacement`
- `apps/web/components/editor/extensions/block-style.ts` — `setBlockBackground(pos, color)`
- `apps/web/components/editor/block-shortcuts.ts` — `duplicateBlocksAtPositions`（已支持多选）
- 挂载：`tiptap-editor.tsx` 在 `blockSelectCount > 0` 时渲染 `BlockMultiSelectBar`

**不做**：重建 editor；改 blockId / document JSON / revision / 队列 / 角色 RPC / ydoc；改框选命中算法；评论/建议/AI/技能多选；表格多单元格编辑；API/加载诚实性；画布/日历。

## 目标行为

### A. 转换成（批量 Turn into）
- 工具栏增加「转换成」按钮；点击打开紧凑菜单（共享 `Button` + 现有 popover/浮层模式，可复用 `EditorPopover` 或轻量 `Popover`，与 bubble/块菜单密度一致）。
- 选项来自 `BLOCK_COMMANDS` 中 `canTransform === true` 的命令（段落/标题/列表/待办/引用/代码/标注/折叠等），标签与图标与单块菜单一致。
- 对每个选中位置：若节点类型在 `TEXT_TRANSFORMABLE_TYPES`，用既有 `replaceBlock` / `command.run` 语义转换（**从下往上**处理位置，避免位移错乱）；保留各块 `id`（`preserveBlockId` / `buildBlockReplacement` 既有路径）。
- 若选中含不可转换的结构化块（table / image / htmlEmbed 等）：可转换的仍转换；不可转换的跳过；工具栏或 toast 用一句话说明「已跳过 N 个结构化块」（也可在全是不可转换时禁用「转换成」）。
- 转换后：更新多选到**新位置**（若插件因 `docChanged` 清空了选择，应在同一事务 meta 或紧随其后的 dispatch 里重新设回新位置，让用户仍看到多选高亮）；一次撤销应回到转换前。

### B. 颜色（文字色 + 块背景）
- 工具栏增加「颜色」按钮 → 子面板两区：**文字颜色**（`TEXT_COLORS`，对每块内文本 `setColor` / `unsetColor`）与 **背景颜色**（`BACKGROUNDS`，对每块 `setBlockBackground(pos, value)`）。
- 色板 swatch 须有可访问名称（title / aria-label）；用共享 `Button`。
- 只读编辑器时按钮 `disabled`（与现有 duplicate/delete 一致）。
- 批处理同样自下而上；尽量一次事务或连续事务仍可用一次 Undo 回退（优先一次事务；若 TipTap 命令限制则文档说明并测 Undo）。

### C. 上移 / 下移（整组）
- 工具栏增加「上移」「下移」。
- **仅当**选中块是同一父节点下的**连续兄弟**时启用；否则按钮 disabled，并 `title` 说明「请选择连续的块再移动」。
- 行为：整组与相邻未选中兄弟交换（方向 -1 / +1），类似单块 `moveBlock` 但移动整段选区；边界时 no-op。
- 移动后保持多选高亮在新位置；一次 Undo 恢复。

### D. 包裹为标注 / 折叠
- 工具栏增加「标注」与「折叠」（或一个「包裹」菜单含两项）：
  - **标注**：把选中的连续顶层块包进一个 `callout`（默认 emoji `💡`）；非连续或非顶层时 disabled 并说明。
  - **折叠**：包进 `details`（summary 可用首块文本或「折叠」占位，content 为其余块 / 全部块——选一种写清并测；优先：summary = 首块纯文本截断，content = 其余块；若仅一块则 summary 为空段落 + content 放该块的合理等价实现，与单块转 details 命令对齐更佳）。
- 包裹后选中新容器块（单选即可）或保持可撤销；不破坏 blockId。

### E. 保留并打磨现有三项
- **创建副本 / 删除 / 取消**保留；删除对含复杂块（table/image/columns/details 等或大体量）时用 `showConfirm`（`components/ui/prompt-dialog.tsx`）二次确认，对齐单块删除体验；取消仍 Esc 等效。
- 状态文案「已选 N 个块」保留；可加简短分隔或分组，但不要做成第二套巨型块菜单。

### F. 测试与回归
- 扩展 `block-multi-select-bar.test.tsx`（及必要的纯函数测）：批量转换成标题、批量背景色、连续块上移、非连续禁用、包裹 callout、只读禁用、Undo。
- 既有 `block-multi-select` / `block-shortcuts` / `block-commands` / `combination-regression` 继续绿。
- 保持现有 e2e 选择器；若改 aria-label 同步测试。

## 建议改动文件

- 必改：`apps/web/components/editor/block-multi-select-bar.tsx`（及同目录测试）
- 很可能：新建 `block-multi-select-actions.ts`（或扩展 `block-multi-select.ts` / `block-shortcuts.ts`）放纯函数：批量 transform、批量背景、整组 move、wrap callout/details、选区是否连续等
- 可选：`apps/web/app/globals.css` 仅密度/分组小补丁（`.block-multi-select-bar`）
- 一般不改：`tiptap-editor.tsx` 框选逻辑、`slash-trigger`、bubble 工具栏、单块 `block-action-menu` 的信息架构（可 **抽取共享** `TEXT_COLORS`/`BACKGROUNDS`/`TEXT_TRANSFORMABLE_TYPES` 到小模块供两边 import，避免复制常数）

## 验收标准

- [ ] 框选 ≥2 可转换块后，「转换成」可批量变为标题/列表等；blockId 保留；Undo 一次还原。
- [ ] 「颜色」可批量设文字色与块背景；色板可访问；只读禁用。
- [ ] 连续兄弟可整组上移/下移并保持多选；非连续按钮禁用且有说明。
- [ ] 连续顶层块可包裹为 callout / details；Undo 可用。
- [ ] 删除复杂多选走 `showConfirm`；副本/取消行为不回归。
- [ ] 未重建 editor；未改 document JSON 形态约定 / revision / 队列 / ydoc；未在祖先加 `transform`/`contain`。
- [ ] 仅用现有 design tokens + 共享 `Button`/`Popover`/`showConfirm`；无新 UI 库。
- [ ] `tsc` / `lint` / `vitest run` 本地全绿；开 PR；CI 五项全绿后 squash 合并。

## 约束（硬）

- 只用现有 design tokens / 共享组件；不引入新 UI 库。
- **不为排版重建 editor 实例**；不改 blockId / document JSON / revision / 队列 / 角色 RPC / ydoc 保存顺序。
- 不在编辑器/浮层祖先加 `transform` / `contain`。
- 保持现有 e2e 选择器；必要时同步改测试。
- **不做**：框选手势重写、单块菜单重做、评论/建议/AI 多选、表格编辑、封面/图标页头、API/加载诚实性、画布、日历。
- 不 force push、不直推 master；不杀 3000/3200；不覆盖 clone。
- `PROGRESS.md` 仅本地；开 PR 后不推纯文档提交。额度约 3% 写本目录 `HANDOFF.md`。

## 推荐分支

`feat/notes-multi-block-selection-toolbar`
