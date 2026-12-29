# 任务：构思画布 — 版面模块「转为自由定位」（与「移入区块」对称）

> 执行 Agent：Codex（ChatGPT App CLI 0.163，模型 **gpt-6.1-sol**）
> 难度：普通（新增纯函数命令 + 属性栏/右键入口 + 单测；复用 scene 世界坐标与既有 freeItem 路径）
> 规划：Organize 接力看护；方向：笔记 / **构思画布** / 日历 UX
> 基线：master@`d60fff4`（`feat(notes): 标注图标搜索与语义色调、折叠块键盘体验 (#500)`），先 `git pull --ff-only`

仓库：`/Users/k/Documents/ZCode/Organize`。只做下面这一件事，不要扩大范围。

## 用户能感受到的变化

在构思画布里选中版面里的**文本或图片模块**后，属性栏和右键菜单多一项「转为自由定位」：模块离开自动排版，变成可拖动的自由元素，位置大致落在原来的屏幕位置；一次 ⌘Z 整步撤销。已有自由元素「移入区块…」的反向操作补齐，用户不用再靠剪切+粘贴绕路。

## 现状问题（已查代码）

- `attachFreeItemToRegion`（`apps/web/lib/canvas/commands.ts`）已把自由文本/图片迁回区块；属性栏有「移入区块…」对话框（`canvas-property-bar.tsx`）。
- 自由容器模型只允许 `CanvasTextBlock | CanvasImageBlock`（`model.ts` `CanvasFreeItemBlock`）。
- 版面模块属性栏只有复制 / 上移 / 下移 / 删除，**没有「抽出为自由」**；右键菜单（`canvas-context-menu.tsx`）也没有该项。
- 场景布局 `lib/canvas/layout.ts` 的 `SceneBlockBox` 已有模块世界坐标 `{x,y,width,height}`，可直接作为落点与宽度。
- 计划文档 `docs/idea-canvas-plan.md` 写明首版不做拖放无损互转，但**显式菜单动作**是合理的对称补齐，不引入拖放状态机。

## 目标行为

1. **纯函数命令** `detachBlockToFree(doc, { blockId }, newId?)`（建议放在 `commands.ts`，+ `commands.test.ts`）：
   - 仅当目标块 `type === "text" | "image"` 时成功；其它类型（button / divider / embed / list / materialCard 等）返回 `null`（调用方 toast）。
   - 用 `buildScene(doc)`（或等价）取该块的 `SceneBlockBox`；若场景里找不到，可用版面原点 + 默认宽作兜底，但测试要覆盖正常路径。
   - 从所属列 `blocks` 中移除该块；若列变空，按现有 `deleteBlock` 同类清理规则处理空列/空分区（**复用或抽公共**，禁止两套语义）；不要删掉整页。
   - 向 `freeItems` 追加一项：新 `item.id`，**保留原 `block.id` 与内容深拷贝**（或整块迁出不改 block.id——与 `attachFreeItemToRegion` 对称：那边是 structuredClone 后推入列；抽出时建议**迁出同一 block 对象/克隆且保留 block.id**，避免无谓换 id；连接线目前只挂 freeItems，版面块无 connector，无级联问题）。
   - `x/y/width` 取自 scene box（width 至少 80）；`zIndex = nextZIndex`。
   - 超 `CANVAS_LIMITS.maxFreeItems`（100）时整体失败返回 `null`。
   - 返回选区 `{ kind: "free", itemId }`，一次 `apply("转为自由定位", …)` 可整步撤销。
   - 多选 `blocks`：属性栏/菜单可对「全部为 text/image」的选区一次抽出（一次 apply，失败则整批不改）；若混有不支持类型，toast 说明并 no-op。

2. **属性栏**：单选版面模块且类型为 text/image 时，在复制/上移/下移旁或下方加 `Button`「转为自由定位」（outline/sm，现有 token）；其它类型不显示或 disabled + title 说明「仅文本和图片模块可转为自由定位」。多选全为可转类型时显示「转为自由定位（N）」。

3. **右键菜单**：选区为单个 text/image 模块或多选全可转时，在「创建副本」与「删除」之间加「转为自由定位」；只读/预览置灰。

4. **Toast**：成功可简短提示「已转为自由定位，可拖动调整；可用属性栏「移入区块…」归位」；失败（上限/类型）用现有 toast 模式说明。

5. **不改**：document JSON schema 形状（仅使用已有 freeItems）、revision/保存队列/角色 RPC/ydoc 顺序；不在祖先加 transform/contain；不引入新 UI 库；保持现有 e2e 选择器（新加 data-testid 可以）；不做拖放互转、不做 list→text 隐式转换。

## 主要改动文件（预计）

- `apps/web/lib/canvas/commands.ts` + `commands.test.ts`（核心 + 空列清理 + 上限 + 撤销选区）
- `apps/web/components/canvas/canvas-property-bar.tsx`
- `apps/web/components/canvas/canvas-context-menu.tsx` + `canvas-context-menu.test.tsx`
- 可能 `canvas-workspace.tsx`（若右键 action 在此分发）
- 可选 e2e：`apps/web/e2e/canvas-*.spec.ts` 增 1～2 例（桌面宽度），非必须若单测已严

## 验收标准

- [ ] 正文/标题/图片模块：「转为自由定位」后离开版面，出现在原世界坐标附近，可选中拖动；⌘Z 一次恢复原列位置与内容。
- [ ] 按钮/分隔线/嵌入等：无入口或置灰，不会误删。
- [ ] 自由元素数到上限时拒绝并提示。
- [ ] 与「移入区块…」往返：抽出 → 移入 → 再抽出，内容不丢（图片 asset / 文本 / 样式保留）。
- [ ] 本地 `tsc --noEmit`、`pnpm lint`、相关 vitest 通过；开 PR 后 CI 五项全绿再 squash 合并。
