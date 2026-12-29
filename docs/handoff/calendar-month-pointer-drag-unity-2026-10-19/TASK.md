# 任务：日历「月」桌面网格拖拽改期统一为 pointer（对齐日/周手感）

> 执行 Agent：Codex（ChatGPT App CLI 0.163，模型 **gpt-6.1-sol**；若 pointer 捕获/跨周行拖拽反复翻车可写 HANDOFF 换 **gpt-6-astra**）
> 难度：中（复用 TimeGridView 的 pointer capture + moved 判定 + 幽灵反馈；月视图只换日、保时刻，走既有 `onRescheduleTask`）
> 规划：Organize 接力看护 / 五狗；方向：笔记 / 构思画布 / **日历** UX（用户可感知的交互统一）

仓库：`/Users/k/Documents/ZCode/Organize`。基线：master（`e0c4f0e` / 合并 #461 notes-bubble-toolbar-unity，以 `git pull` 后最新为准）。只做下面这一件事，不要扩大范围。

## 现状问题（用户能感受到）

`/tasks/calendar` 顶栏「日 / 周 / 月 / 年」：

- **日 / 周（桌面）**：`TimeGridView` —— **pointer** 拖拽、`setPointerCapture`、幽灵卡、目标列高亮、未挪动则当点击进详情；手感一致。
- **月（桌面 `md+`）**：任务条仍是 **HTML5 `draggable` + `onDragStart/Over/Drop`**：
  - 浏览器原生拖影，没有日/周那种虚线幽灵条与「落在哪一天」的清晰反馈（仅有 cell `ring`）；
  - 部分浏览器 / 触控板手感差，与刚统一的日网格割裂；
  - `click` 与 drag 容易打架（拖完仍可能触发进详情）。
- **手机月视图**仍是议程列表（无格子拖拽）——本轮 **不改**。

#459（`calendar-day-time-grid-unity`）验收明确 **「不做：月视图 HTML5 拖拽重写」**，本轮专门补这块。

代码锚点（实盘，HEAD `e0c4f0e`）：

- `apps/web/components/tasks/task-month-view.tsx`
  - `TimeGridView`（约 L137+）：pointer 拖拽范本（`startTimedDrag` / `moveDrag` / `endDrag`、幽灵、`movedRef`）。
  - `mode === "month"` 桌面周行（约 L982–1060）：`draggable` / `onDragOver` / `onDrop` / `colFromEvent` / `dragTaskId` / `dragOverDate`；段布局 `layoutWeekSegments`。
  - `TaskMonthView` 状态：`dragTaskId` / `dragOverDate`（约 L830–831）。
- `apps/web/app/(main)/tasks/calendar/page.tsx`：`onRescheduleTask` → `computeDragReschedule`（整段平移保时长）+ 失败 toast「改期失败」——**回调签名不要改**。
- `apps/web/lib/tasks/reschedule.ts`：`computeDragReschedule`（纯函数，已有测可复用）。
- 单测：`apps/web/components/tasks/task-month-view.test.ts`（已覆盖 `layoutWeekSegments` / 时间网格；本轮补月拖目标列纯函数即可）。
- e2e：`.organize-calendar-screen`、模式文案「日/周/月/年」「议程」（`apps/web/e2e/ui-adoption.spec.ts`）——保持。

## 目标行为

1. **月桌面网格**：去掉任务条上的 HTML5 `draggable` / `dataTransfer` / 行级 `onDragOver`/`onDrop`。改为与日/周同族的 **pointer** 拖拽：
   - `pointerdown` → `setPointerCapture`；`pointermove` 更新目标日；`pointerup`/`pointercancel` 结算或取消。
   - 仅当真正挪到**另一天**才调用 `onRescheduleTask(taskId, nextDate)`；`nextDate` 须 **保留原墙钟时分**（与现 HTML5 drop 一致：`new Date(y, m, d, start.getHours(), start.getMinutes())`）。
   - 未移动（或落回原日）：**当作点击** → `onTaskClick?.(task)`（或等价：不触发改期、允许既有 click；禁止「拖完又进详情」双动作）。
2. **视觉反馈**（对齐日/周，禁止新 UI 库）：
   - 拖动中源条 `opacity` 降低（可沿用现逻辑）；
   - 目标日单元格高亮（可继续用 `dragOverDate` + `bg-primary/10 ring-2 ring-inset ring-primary`）；
   - **幽灵条**：在目标周行上按目标列画一条与源段同高的虚线/半透明条（单日宽即可；跨天任务拖动时幽灵按「落点日起的同跨度」或「单日占位」二选一，**优先实现稳的单日幽灵**，跨天条 drop 后仍由 `layoutWeekSegments` 重排）。
3. **目标列计算**：从指针 `clientX` 相对**当前周行**宽度映射到 0–6（可抽出纯函数，例如 `monthColFromClientX(clientX, rowRect)`，便于单测）；跨周行拖时，目标日 = 指针所在周行的那一列日期（监听周行 `pointermove` 或在捕获元素上用 `elementFromPoint` / 周行 ref 列表——选一种简单稳妥实现，**不要**引入 DnD 库）。
4. **跨天段**：拖的是整段任务的 **start 日**平移（与现 HTML5 行为一致）；不在本轮做「只拖段端点改跨度」。
5. **不改**：日/周 `TimeGridView` 行为；手机月议程；年视图；事件底部 resize 改时长；顶栏 Button 统一（可另开任务）；`computeDragReschedule` 语义；DB/RLS；e2e 选择器与模式文案。

## 建议改动文件

- 必改：`apps/web/components/tasks/task-month-view.tsx`（月桌面拖拽改为 pointer + 幽灵/高亮；可删 HTML5 路径）
- 必改：`apps/web/components/tasks/task-month-view.test.ts`（抽出的列映射 / 目标日拼装纯函数单测；`layoutWeekSegments` 回归仍绿）
- 一般不改：`calendar/page.tsx`、`lib/tasks/reschedule.ts`（回调与纯函数已够用）
- 可选：极少量 globals.css token 类（优先 Tailwind + 既有 CSS 变量）

## 验收标准

- [ ] 桌面月视图：按住任务条拖到另一天，松手后走 `onRescheduleTask`，时刻不变；失败仍 toast「改期失败」。
- [ ] 拖动中有目标日高亮 + 幽灵反馈；无浏览器默认大拖影依赖。
- [ ] 轻点（几乎未移动）仍打开任务详情；拖成功改期后 **不会**再导航进详情。
- [ ] 日/周网格拖拽与手机月议程无回归。
- [ ] `tsc` / `lint` / `vitest run` 本地全绿；新增/扩展单测覆盖列索引边界（0 / 6 / 夹紧）。
- [ ] 开 PR，CI 五项（verify / db-test / e2e-test / sw-e2e / collab-e2e）全绿后 squash 合并。

## 约束（硬）

- 只用现有 design tokens / 共享组件；不引入新 UI 库 / 新 DnD 库。
- 不重建编辑器；不碰笔记 TipTap / 画布 viewport 坐标与 CAS。
- 不改 `blockId` / document JSON / revision / queue / role RPC / ydoc 保存顺序。
- 不在日历祖先加 `transform` / `contain`（避免拖拽坐标偏移）。
- 保持 e2e 选择器（`.organize-calendar-screen` 等）与「日/周/月/年」「议程」文案。
- **不做**：事件 resize 改时长；年视图钻取；顶栏/对话框 Button 统一；乐观补丁大重构；API/加载诚实性；改 countdown API。
- 不 force push、不直推 master；不杀 3000/3200；不覆盖 clone。

## 推荐分支

`fix/calendar-month-pointer-drag-unity`
