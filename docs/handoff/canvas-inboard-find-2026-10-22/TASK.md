# 构思画布：画布内查找（⌘F）

方向：功能 / 用户体验（构思画布）。一个 PR 做完。轮次：画布（上一任务 notes-file-attachment-toolbar #518 → master `01b3caa`）。

## 现状问题（已在 master `01b3caa` 勘察确认）

列表页已有标题/摘要搜索（#492），大纲只能点页面/区块定位，**打开一张多页、多便签、多连接线的画布后，无法按关键字快速找到内容**：

1. `canvas-shortcuts.ts` 无 `find`；工作区未拦截 ⌘/Ctrl+F，浏览器原生查找会扫 DOM（含面板文案、aria），跳不到世界坐标对象，也不会选中模块。
2. 笔记侧已有成熟模式：`NoteFindBar` + `lib/editor/note-find-replace.ts`（顶栏查询、计数、上下一处、Esc 关闭）。画布没有对等物。
3. 可检索文本散落在：页面名 / 区块名、版面内 text / list / button / materialCard / embed.title、自由文本与便签、连接线 `label`。形状无正文，不必搜。

近期已交付且不要重做：#516 PNG 导出、#513 自由形状、#510 便签、#507 大纲排序、#504 预览翻页、#501 转自由、#498 连接线（含连接线工具条改箭头/线型/颜色/标签）、#495 链接卡、对齐/分布/层级/缩放/吸附/剪贴板/小地图/触屏。列表搜索也不要重做。

## 目标行为（用户能感受到的）

### A. 打开 / 关闭

1. 编辑态与只读/预览态均可查找（只读用户也要能定位内容）。在非文本编辑焦点时按 **⌘F / Ctrl+F** 打开查找条；已打开时再按一次把焦点拉回查询框并全选（与笔记 `focusNonce` 同思路）。
2. 焦点在自由/版面文本编辑（textarea / contentEditable）或属性栏/大纲改名输入时：让位给原生编辑，**不要**抢走 ⌘F（与现有 ⌘Z 让位 `isTypingTarget` 一致）。
3. **Esc**（非 IME 合成）关闭查找条并清除命中高亮；有打开的 dialog 时 Esc 先让 dialog（`hasOpenDialog`）。
4. 查找条放在画布顶栏附近（建议 `canvas-header` 下方或与 `note-find-bar` 同视觉：圆角边框 + `bg-background/95`），**不要**居中 Dialog 挡画布。`data-testid="canvas-find-bar"`，`aria-label="画布内查找"`。

### B. 检索范围与命中模型

纯函数（建议 `apps/web/lib/canvas/board-find.ts`）对 `CanvasDoc` + query 返回有序列表（上限建议 100）：

| kind | 匹配字段 | 跳转选区 |
| --- | --- | --- |
| `board` | `board.name` | `{ kind: "board", boardId }` |
| `region` | `region.name` | `{ kind: "region", boardId, regionId }` |
| `block` | text / list / button.label / materialCard.text / embed.title（版面内块） | `{ kind: "block", …完整 focus 坐标 }` 或现有 selection block |
| `free` | 自由文本/便签 `block.text`（shape 跳过） | `{ kind: "free", itemId }` |
| `connector` | `edge.label` | `{ kind: "connector", connectorId }` |

规则：

- query `trim()` 为空 → 空数组；大小写不敏感字面量匹配（可复用笔记侧 `escapeRegExp` + `i` 标志思路，**不要**依赖 ProseMirror）。
- 每个对象只记**首个**命中；snippet = before/match/after（半径约 24 字），与笔记一致。
- 稳定排序：文档顺序（boards → regions → sections/columns/blocks → freeItems → connectors）。
- **不做替换**（画布结构复杂，本任务只做查找+跳转）。

### C. 跳转与反馈

1. 计数：`N / M`（无命中 `0 / 0`）；Enter / ↓ / 「下一处」前进，Shift+Enter / ↑ / 「上一处」循环。
2. 当前命中：`store.select(…)` + 调用现有 `fitSelection` / `zoomToFitBounds`（与 Shift+2 同路径），让对象进入视口；不要手写另一套坐标。
3. 视觉：在对应 DOM 上短暂加高亮 class（如 `canvas-find-hit`，复用或贴近 `.organize-search-hit` 的 ring/背景 token），切换命中时只保留当前一个。连接线可选中已有 `is-selected`，可叠加 class。
4. 可选：查询非空时展开简短结果列表（页面名 · 类型标签 · snippet），点一行跳到该命中；窄屏可只保留计数+按钮。
5. 快捷键说明：在 `canvas-shortcuts-dialog` 增加「查找」一行（⌘F）；`matchCanvasShortcut` 增加 `"find"`。

### D. 非目标（禁止膨胀）

- 不做替换 / 正则 / 全词 / 大小写开关（默认不敏感即可）。
- 不改列表页搜索、命令面板、大纲树结构。
- 不改 document JSON / schemaVersion / revision / CAS / 保存队列 / 角色 RPC / ydoc。
- 不做 PDF、画框/分组持久化、锁定、连接线端点重绑、属性栏大改。

## 实现建议（可微调，须可测）

1. `apps/web/lib/canvas/board-find.ts` + `board-find.test.ts`：收集命中、排序、snippet、上限、空 query。
2. `apps/web/components/canvas/canvas-find-bar.tsx`（+ 轻量组件测）：受控 query、计数、上下、关闭；回调 `onActivateHit(hit)` / `onClose`。
3. `canvas-workspace.tsx`：挂载条、订阅 doc、⌘F / Esc、激活时 select + fitSelection；文本编辑焦点让位。
4. `canvas-shortcuts.ts` + dialog：注册 find。
5. `globals.css`：`.canvas-find-bar`、`.canvas-find-hit`（只用现有 token；不对画布祖先加 transform/contain）。
6. e2e：`apps/web/e2e/canvas-inboard-find.spec.ts`——打开含已知文案的 mock 画布 → ⌘F → 输入 → 断言条可见与计数 → 下一处后选区/适合发生变化（可用 `data-testid` / aria）。

可参考：`apps/web/components/editor/note-search-dialog.tsx`、`lib/editor/note-find-replace.ts` 的交互与 snippet，但命中源必须是 canvas model，不要接 TipTap。

## 界面约束

- 只用现有设计 token、共享 `Button` / input 样式、`@/components/icons`（Search / ArrowUp / ArrowDown / X）。
- 保持现有 e2e 选择器；新条稳定 `data-testid="canvas-find-bar"`、查询框 `aria-label="查找画布内容"`。
- 手机只读预览：仍可用查找（顶栏有空间则显示；极窄可 icon 打开同一条）。

## 验收标准

1. 多页画布中 ⌘F → 输入某页面名/正文/便签字/连接线标签 → 计数 ≥ 1，Enter 循环命中，视口落到对象且选中正确 kind。
2. 文本编辑焦点下 ⌘F 不打开画布查找条；Esc 关闭条；只读/预览可查。
3. 空 query 无命中；无匹配显示 0/0；纯函数单测覆盖多类型与排序。
4. 至少 1 条 e2e；本地 `npx tsc --noEmit`、lint 零警告、相关 vitest 过；CI 五项（verify、db-test、e2e-test、sw-e2e、collab-e2e）全绿后 squash 合并。

## 建议改动面

- `apps/web/lib/canvas/board-find.ts`（+ test）
- `apps/web/components/canvas/canvas-find-bar.tsx`（+ test）
- `canvas-workspace.tsx`、`canvas-shortcuts.ts`、`canvas-shortcuts-dialog.tsx`
- `apps/web/app/globals.css`（少量）
- `apps/web/e2e/canvas-inboard-find.spec.ts`
