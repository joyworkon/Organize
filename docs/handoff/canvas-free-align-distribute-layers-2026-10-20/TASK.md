# 任务：构思画布——自由元素对齐/分布 + 图层前后（canvas-free-align-distribute-layers-2026-10-20）

方向：功能 / 交互手感（Kode 2026-10-19：重点笔记、构思画布、日历；任务要用户能明显感受到）。本任务接在自由元素多选（#469 一带）与触屏/小地图（#476）之后：多选后属性栏只有复制/删除，没有对齐分布；自由元素虽有 `zIndex`，界面上无法调前后。

## 现状问题（已查代码）
1. **多选自由元素只能删/复制**：`canvas-property-bar.tsx` 在 `selection.kind === "frees"` 时只有「复制」「删除」，文案还写「样式请单独选中后调整」。框选/Shift 多选已经能一起拖、微调、⌘D，但用户无法把几个便签左对齐、顶对齐或均分间距——还得一个个手拖。
2. **没有图层前后**：`CanvasFreeItem` 有 `zIndex`，粘贴/新建用 `nextZIndex`，渲染用 `style.zIndex`，但属性栏、右键菜单、快捷键都没有「置于顶层 / 底层 / 上移一层 / 下移一层」。重叠的自由文本和图片只能靠新建顺序碰运气。
3. **右键菜单**（`canvas-context-menu.tsx`）对自由元素只有复制/剪切/粘贴/删除类，没有对齐与图层。

## 目标行为
### A. 对齐（≥2 个自由元素）
对当前多选（`frees`）按**选区外接矩形**对齐，一次 `apply` 一条撤销：
- 左对齐 / 水平居中 / 右对齐：改每个成员的 `x`（宽不变）。
- 顶对齐 / 垂直居中 / 底对齐：改每个成员的 `y`（高用 scene 里已测的 `height`，与 `groupBounds` / 框选一致；不要猜固定高）。
纯函数建议：`alignFreeItems(members, mode) → { itemId, x?, y? }[]`，放在 `lib/canvas/free-align.ts`（或扩 `free-selection.ts`）。

### B. 分布（≥3 个自由元素）
- 水平分布：按当前中心 x（或左缘）排序后，使相邻项之间的**间隙**相等（外接矩形左右两端不动）。
- 垂直分布：同理，上下两端不动。
不足 3 个时按钮 disabled 并有 title 说明。一次 apply 一条撤销。纯函数：`distributeFreeItems(members, axis)`。

### C. 图层前后（1 个或多个自由元素）
对当前选中的自由元素（`free` 或 `frees`）：
- 置于顶层：选中项得到高于其余所有自由元素的连续 zIndex，并保持选中项之间的相对顺序。
- 置于底层：同理落到最低。
- 上移一层 / 下移一层：与「紧邻的未选中项」交换层级（多选时整组相对未选中项移动一层）。
纯函数：`reorderFreeZIndexes(allItems, selectedIds, action) → { itemId, zIndex }[]`（只返回需要改的项亦可）。通过已有 `updateFreeItem(..., { zIndex })` 写入；一次 apply。

### D. 界面入口（必须都能做完）
1. **多选属性栏**（`frees`）：在复制/删除旁加对齐 6 钮 + 分布 2 钮（共享 `Button` ghost/sm + lucide 图标，`aria-label`/`title` 中文；可用 `role="group"` 分组「对齐」「分布」）。不足 2/3 个时对应组 disabled。
2. **单选自由元素属性栏**：加图层四钮（顶层/上移/下移/底层）；多选 `frees` 同样提供图层四钮。
3. **右键菜单**：选中自由元素时增加「对齐」子组（≥2 才启用）、「分布」子组（≥3）、「图层」子组；不要引入新菜单库，沿用现有 `ContextMenu*`。
4. **快捷键（可选加分，不做也不挡合并）**：若现有 `canvas-shortcuts.ts` 好接，可为对齐/图层补几条并写入快捷键说明；没有把握就别加，避免和浏览器/系统快捷键冲突。
5. 样式：只用现有 token 与 `canvas-property-bar` / context-menu 视觉；不在画布祖先加 transform/contain。

### E. 不要做的
- 不改版面（board）内模块的多选对齐（`blocks` 多选仍可只保留删除；本任务专注自由元素）。
- 不改 document schema、blockId、revision、保存队列、角色 RPC、ydoc。
- 不引入新 UI 库；不为排版重建 editor。

## 涉及文件（参考，以实际勘察为准）
- `apps/web/lib/canvas/free-selection.ts`、`commands.ts`（`updateFreeItem`）、新建 `free-align.ts` / `free-layers.ts`（或合并）
- `apps/web/components/canvas/free-item-actions.ts`（可加 `applyAlign…` / `applyReorder…` 封装一次 apply）
- `canvas-property-bar.tsx`、`canvas-context-menu.tsx`、`canvas-shortcuts.ts` / dialog（可选）
- `apps/web/app/globals.css` 仅当属性栏分组需要极少量样式
- 单测：对齐/分布/图层纯函数；属性栏或菜单可补轻量组件测

## 约束
- 不 force push、不直推 master；CI 五项全绿后 squash 合并。
- 不杀 3000/3200 端口；不覆盖 clone。
- 开 PR 后不要再推只改文档/PROGRESS 的提交；PROGRESS.md 只留本地。
- 保持现有 e2e 选择器；必要时同步改测试。
- 一个 PR 能做完。

## 验收标准
1. 选 2+ 自由元素：属性栏与右键能左/中/右、顶/中/底对齐；撤销一次回到原位。
2. 选 3+：水平/垂直分布后两端不动、中间间隙相等；撤销一次恢复。
3. 单选或多选：置于顶层后选中项都在未选项之上；底层相反；上移/下移一层与紧邻未选项交换；重叠时肉眼能看出前后变化。
4. 纯函数单测覆盖对齐、分布、图层边界（1 个、2 个、已在顶层再顶层、空选等）。
5. 本地 `npx tsc --noEmit`、`npm run lint`、`npx vitest run` 全过；CI 五项全绿后合并。
6. PR 描述先写用户能感受到的变化，再写技术细节与视觉变化。
