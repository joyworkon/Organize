# 任务：笔记表格列宽拖拽调整

方向：笔记编辑体验（Kode 2026-10-19 起：功能、界面统一性、用户体验；重点 笔记 / 画布 / 日历）。上一任务为日历就地勾选完成 + 显示选项（PR #496 → `7b23776`）。

## 现状问题（已查代码）
- `apps/web/components/editor/table-direct-controls.tsx`：
  - **行高可拖**：底部有 `table-row-resize-handle`（`beginRowResize` + `setTableRowHeight`），键盘 ↑/↓ 微调，Esc 取消，预览 class 实时反馈。
  - **列宽不能拖**：列边界只有「插入列」的 `table-boundary-add-column`（Plus），没有对称的列宽 resize handle。列控件只能选择/拖动整列重排/删列/右侧加列。
- `apps/web/components/editor/table-controls.tsx` 浮动工具栏有「平均分布列宽」（`equalizeActiveTableColumns`，实际是清掉 `colwidth` 回均分），但用户无法像 Notion 那样拖列边界改宽。
- TipTap 表格单元格已有 `colwidth: number[] | null` attrs；`table-style.ts` 渲染时会读 colwidth 写 inline width，也有 `hasCustomColumnWidths` / `equalizeActiveTableColumns`，但**没有** `setTableColumnWidth(editor, tablePos, columnIndex, width)` 一类写入 API。
- 合并单元格时列宽写入需正确更新涉及该列的每个 cell 的 `colwidth` 数组（含 colspan>1 的偏移），不能只改首行；坏数据要容错。

## 目标行为
A. **列边界拖拽改宽**：在相邻两列之间（以及最右列右缘）显示竖直 resize handle（`role="separator"` `aria-orientation="vertical"`），拖动实时预览列宽，松手写入 `colwidth`；最小列宽有下限（建议 ≥48px，与行高 `MIN_ROW_HEIGHT` 同量级自定并写进常量）；指针捕获、Esc 取消并还原预览；拖动时 `cursor: col-resize`。
B. **键盘微调**：handle 聚焦时 ←/→（或 [ / ]）每次 ±4px，立即写入；有 `aria-valuemin` / `aria-valuenow`。
C. **写入 API**：在 `extensions/table-style.ts` 新增 `setTableColumnWidth(editor, tablePos, columnIndex, widthPx)`（或等价），更新该列所有相关 cell 的 `colwidth`；合并单元格按 colspan 偏移正确改对应槽位；单测覆盖普通列、合并列、越界、null→有值、与 `equalizeActiveTableColumns` 互操作（均分后再拖某一列应出现自定义宽度）。
D. **与现有控件共存**：不挡「插入列」Plus、不挡列 grip 拖动重排；resize handle 热区与插入按钮错开（可仿行：行是底边 resize、侧边 insert；列则右缘 resize、顶边 insert）。拖列宽时不要启动列重排 drag。含合并单元格时仍允许改宽（按可见列几何），若实现上过难再在 PROGRESS 写明降级策略。
E. **双击边界恢复该列均分（可选加分）**：双击某列右缘 clear 该列自定义宽度（或整表 equalize 仅当双击角落）——做不到可跳过并注明。
F. **工具栏文案**：保留「平均分布列宽」；若当前无自定义宽度可禁用或保持可点（idempotent）。不引入新图标库。
G. **触控**：resize handle 热区 ≥ 8–12px 可视 / 扩大 hit；手机横滑改宽可用（pointer 事件，不依赖 hover 才出现——聚焦表格或选中时显示，与行高 handle 同一可见性策略）。

## 涉及文件（预估）
- `apps/web/components/editor/table-direct-controls.tsx`（主要 UI）
- `apps/web/components/editor/extensions/table-style.ts`（`setTableColumnWidth` + 单测）
- `apps/web/components/editor/table-direct-controls.test.tsx`（补列宽拖拽/键盘/Esc）
- `apps/web/app/globals.css`（`.table-column-resize-handle` 等，复用现有 token）
- 必要时轻触 `table-controls.tsx`（文案/禁用态）

## 约束
- 只用现有设计 token 与共享组件，不引入新 UI 库。
- 不为排版重建 editor 实例；不改 blockId / document JSON schema 字段名（只用已有 `colwidth`）/ revision / 保存队列 / 角色 RPC / ydoc 保存顺序；不在编辑器祖先加 transform/contain。
- 不加 migration、不改 RLS。保持现有 e2e 选择器；表格相关既有单测不得回退。
- 拖拽/插入/删除/合并/平均分布既有行为零回退。

## 验收
- tsc / lint / vitest 全过；新增单测覆盖：setTableColumnWidth（含合并）、拖拽预览+提交、Esc 取消、键盘微调、最小宽度、与 equalize 互操作。
- 手动：3 列表格拖中间边界、拖最右缘、合并单元格后改宽、刷新后宽度仍在（JSON 持久化）。
- PR 描述先写用户能感受到的变化；CI 五项全绿后 squash 合并。
