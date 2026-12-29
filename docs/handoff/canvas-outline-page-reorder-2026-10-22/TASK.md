# 构思画布：大纲里调整页面顺序（预览翻页跟顺序）

## 现状问题
- 左侧大纲「结构」里，区块有上移/下移，**页面没有**。多页画布只能靠在画布上拖版面改位置，**文档顺序**（`doc.boards` 数组）改不了。
- 预览演示（#504）按 `doc.boards` 顺序翻页与显示页码。用户想先讲第 3 页、再讲第 1 页时，没法在大纲里排出演示顺序，只能靠复制/删建凑合。
- `docs/idea-canvas-usage.md` 写过「页面不按列表上下排序」——这是缺口，不是产品偏好；本任务补上。

## 目标行为（用户能感受到）
1. 大纲每个页面行在复制/删除旁增加「上移页面」「下移页面」按钮（与区块同视觉规格、现有 token/Button/图标），首项上移/末项下移禁用并有 title 说明。
2. 点击后交换 `doc.boards` 相邻项，一次操作一个撤销事务（历史标签如「上移页面」/「下移页面」）；页面在画布上的 x/y **不变**（只改文档顺序，不重排空间坐标）。
3. 选中该页；预览模式下的翻页顺序与页码指示条立即跟新顺序。
4. 只读/预览不可改结构时不显示或禁用（与现有大纲 writable 一致）。
5. （可选加强，有余力再做）选中页面时 `⌥↑` / `⌥↓`（Mac）或 `Alt+ArrowUp/Down` 触发同样命令；输入框聚焦时不抢键。

## 建议改动
- `apps/web/lib/canvas/commands.ts`：新增 `moveBoardInOrder(doc, { boardId, direction: "up"|"down" })`（命名避免与现有空间 `moveBoard` 混淆），单测放 `commands.test.ts`。
- `apps/web/components/canvas/canvas-outline-panel.tsx`（及已有 outline 测试）：页面行加按钮，接线 store.apply。
- 若有预览指示条依赖 index：确认 reorder 后 UI 跟 `doc.boards` 走（通常已是）。
- 相关 e2e：多页画布大纲上移后，预览翻页顺序变化（或至少断言 boards 顺序 / 大纲 aria）；保持现有 e2e 选择器，必要时同步改测试。
- 同步改 `docs/idea-canvas-usage.md` 里「页面不按列表上下排序」那句为实际上移/下移说明（同一 PR，不要单独再推文档提交）。

## 约束
- 只用现有设计 token 与共享组件；不为排版重建 editor 实例。
- 不改 blockId / document JSON 语义字段名、revision/队列/角色 RPC、ydoc 保存顺序；`boards` 仍是同一批对象，仅数组次序变化。
- 不在编辑器/画布祖先加 transform/contain。
- 不改连接线/自由元素数据，除非测试需要夹具。

## 验收
- 本地 tsc、lint、相关 vitest、相关 e2e 通过。
- 手动/单测：3 页画布，把第 3 页上移两次到首位；撤销还原；预览 ←→ 顺序与大纲一致。
- CI 五项全绿后 squash 合并。

## 分支
`feat/canvas-outline-page-reorder`
