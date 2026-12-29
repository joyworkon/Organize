# 构思画布：自由元素锁定

方向：功能 / 用户体验（构思画布）。一个 PR 做完。轮次：画布（上一任务 notes-at-mention-page-picker #520 → master `8bc70c4`）。

## 用户能感受到的变化（目标）

选中便签、自由文本、图片或形状后，可一键**锁定**：锁定后拖不动、改不了尺寸、键盘微移无效，避免排版时误碰；仍可选中查看属性，并可随时解锁。多选里只要有一个锁定项，就不能整组拖/缩放。锁定状态随画布保存，刷新后仍在。

## 现状问题（已在 master `8bc70c4` 勘察确认）

1. `CanvasFreeItem` 只有 `{ id, x, y, width, zIndex, block }`，**没有** `locked` 字段；`validation.ts` 也不认锁定。
2. 属性栏 / 右键菜单 / 快捷键均无「锁定 / 解锁」入口；拖拽（`use-canvas-pointer`）、单件/组缩放手柄、方向键 nudge 只认画布级 `readOnly` / `interactive`，不认逐项锁定。
3. 多份既有任务（便签、形状、查找、PNG 导出、缩放手柄）都把「锁定」列为后续——用户仍无法固定关键元素。

近期已交付且不要重做：#520 笔记 @、#519 画布内查找、#518 附件工具栏、#517 未排期托盘、#516 PNG 导出、#513 形状、#510 便签、对齐/分布/图层/剪贴板/连接线/大纲排序/预览翻页。

## 目标行为

### A. 数据模型（零 schemaVersion 升级）

- 在 `CanvasFreeItem` 增加可选字段 `locked?: boolean`（缺省 / `false` = 未锁；`true` = 锁定）。
- `schemaVersion` **保持 2**（与 `connectors?` 同策略：可选字段，旧文档缺省即未锁）。
- `validation.ts`：若存在 `locked`，必须是 boolean；非法则报错。未知其它字段仍按既有规则。
- 命令层提供纯函数，例如：
  - `setFreeItemsLocked(doc, { itemIds, locked })` → 一步撤销可还原；
  - 或 `toggleFreeItemsLocked`；无效 id 跳过，全无效则 `rejected`。
- 复制/粘贴/复制页面/模板：克隆时**保留** `locked`（新 id）；duplicate 单件默认保留锁定态（用户可立刻解锁）。删除锁定项仍允许（与常见白板一致：锁防误拖，不防显式删除；若实现上选择「锁定也禁删」须在属性栏写清，并单测钉住——**本任务推荐仍允许删除与改样式**，只禁几何变换）。

### B. 交互：锁定后禁止的几何操作

锁定项（`locked === true`）在可编辑模式下：

1. **不能**指针拖移位置；按下应仍可选中，但不进入拖移。
2. **不显示**单件缩放手柄；多选组手柄在组内**任一**锁定项时不显示或 disabled（title：「先解锁再整组缩放」）。
3. **方向键 / Shift+方向键 nudge** 对锁定项无效（多选含锁定：整次 nudge 拒绝或只移动未锁定项——**推荐整次拒绝并可选 toast「先解锁再移动」**，行为更可预期）。
4. 对齐 / 分布：含锁定项时对应按钮 disabled + title 说明（与组缩放一致）。
5. 「移入区块」：锁定项禁用（几何归属变更）。
6. **仍允许**：选中、属性栏改文本/颜色/背景/圆角/图片 fit、图层前后（可选：锁定时也禁图层——**推荐允许图层**，只锁 x/y/width/shape.height）、复制、删除、查找命中、导出 PNG 纳入。

只读 / 预览：无锁定切换入口；行为与现网一致。

### C. 入口（三处语义一致）

1. **自由容器属性栏**：主操作「锁定」/「解锁」按钮（`aria-label="锁定自由元素"` / `"解锁自由元素"`），图标用 `@/components/icons` 的 `Lock` / `Unlock`（若包内无 Unlock 用 Lock 切换 title；禁止手写 SVG / 新引 lucide）。
2. **多选自由元素属性栏**：批量「锁定所选」/「解锁所选」（若已全锁则显示解锁，否则锁定未锁项——PROGRESS 写清规则；简单做法：两个按钮或一个 toggle 以「是否全部已锁」决定）。
3. **右键菜单**：在复制/删除附近加「锁定」/「解锁」（随当前选区）；只读时不出现。
4. **加分（可选）**：`⌘⇧L` / `Ctrl+Shift+L` 切换当前自由选区锁定；写入 `canvas-shortcuts-dialog`。没有把握可省略，避免快捷键冲突。

锁定态视觉：选中框或自由元素容器加可识别标记（如小锁角标或 `is-locked` class 用现有 border/muted token）；不要刺眼大图标挡内容。

### D. 非目标

- 不做版面/区块/模块块锁定、不做持久分组（groupId）、不做旋转、不做 PDF、不做连接线端点重绑。
- 不改 `schemaVersion`、revision、CAS、保存队列、角色 RPC、ydoc 顺序。
- 不在画布祖先加 `transform`/`contain`；零新 npm 依赖。

## 建议改动面

- `apps/web/lib/canvas/model.ts`（类型）
- `apps/web/lib/canvas/validation.ts`（+ 单测用例）
- `apps/web/lib/canvas/commands.ts` 或新建 `free-lock.ts`（+ 单测）：set/toggle locked
- `apps/web/components/canvas/use-canvas-pointer.ts`、`canvas-free-resize-handles.tsx`、`canvas-free-group-resize.tsx`、`free-item-actions.ts`、`canvas-arrange.tsx`
- `canvas-property-bar.tsx`、`canvas-context-menu.tsx`、（可选）`canvas-shortcuts.ts` + dialog
- `apps/web/app/globals.css`（少量 `.is-locked`）
- e2e：`apps/web/e2e/canvas-free-item-lock.spec.ts`——创建/选中自由文本 → 锁定 → 尝试拖移坐标不变 → 解锁后可拖；多选含锁定时无组缩放手柄

## 界面约束

- 只用现有设计 token、共享 `Button`、`@/components/icons`
- 保持现有 e2e 选择器；新按钮稳定 aria-label 如上
- PROGRESS / TASK / PROMPT 只留本地，不提交

## 验收标准

1. 锁定后拖移、单件缩放、nudge 均不改变几何；解锁后恢复。
2. 多选含锁定：无组缩放 / 对齐分布禁用；属性栏可批量解锁。
3. 保存→刷新（或重新加载 doc）后 `locked: true` 仍在；旧文档无该字段视为未锁。
4. 纯函数单测覆盖 set/toggle、校验；至少 1 条 e2e。
5. 本地 tsc / lint 零警告 / 相关 vitest 过；CI 五项全绿后 squash 合并。

## 基线

- master：`8bc70c4e0f5d6d15121cf95b81f8ff2768e54f81`（#520）
- 分支名：`feat/canvas-free-item-lock`
