# 任务：笔记选区浮动工具栏（Bubble）与设计系统 Button 统一

> 执行 Agent：Codex（ChatGPT App CLI 0.163，模型 **gpt-6.1-sol**）
> 难度：中（选区工具栏大量自制 button → 共享 `Button`；按下/焦点态；不动 TipTap 命令与编辑器实例）
> 规划：Organize 接力看护 / 五狗；方向：**笔记** / 构思画布 / 日历 UX（用户可感知的编辑工具栏统一）

仓库：`/Users/k/Documents/ZCode/Organize`。基线：master（刚合并画布 chrome `#460` / `6bf14fd`，以 `git pull` 后的最新 master 为准）。只做下面这一件事，不要扩大范围。

## 当前问题（用户能感受到）

在笔记正文里选中文字时，出现的浮动工具栏（加粗/斜体/下划线/删除线/代码/链接/公式、块类型切换、颜色、表情、插入）全部是**自制**原生 `<button>`（`BubbleButton` 与多处 inline `className="rounded p-1.5 …"`），没有走全站共享的 `Button`（`@/components/ui/button`）。

对比：画布工作区顶栏/缩放/属性栏刚在 `#460` 统一到共享 `Button`（焦点环、禁用态、按下态、危险操作）；侧栏、笔记顶栏更多菜单等也早已用 `Button`。用户在笔记里划词排版时，工具栏看起来像「另一套产品」：

- 激活态（如已加粗）只有 `bg-accent text-primary`，没有 `aria-pressed`，屏幕阅读器/键盘用户分不清开关状态。
- 焦点环不统一：自制 `rounded p-1.5` 没有 `focus-visible:ring`，Tab 进工具栏时几乎看不见焦点。
- 块类型下拉触发器、颜色/表情/插入触发器同样是自制 button，打开态与画布工具钮按下态不一致。
- 二级菜单行（色板项、块类型项、插入项）仍是自制行按钮——本任务**优先统一主工具条与触发器**；菜单行可改为共享 `Button` variant=ghost size=sm **或**保留紧凑 list item 但补齐 `focus-visible` + 键盘可达（见目标）。

**不做**：重建 editor 实例、改 blockId/document JSON/revision/队列/角色 RPC/ydoc、斜杠菜单/块操作菜单整页重做、bubble 定位算法大改。

代码锚点（实盘）：

- `apps/web/components/editor/bubble-toolbar.tsx`（约 728 行）：`BubbleButton`、`Dropdown` 触发器、色板/表情/插入面板内 button、块类型切换。
- 挂载：`apps/web/components/editor/tiptap-editor.tsx` 引用 `BubbleToolbar`（约 L1452）。
- 共享：`apps/web/components/ui/button.tsx`（ghost / icon / sm；画布 `#460` 用过 `aria-pressed` + ghost 按下态）。
- 参考实现：`apps/web/components/canvas/canvas-workspace.tsx` 顶栏/缩放 Button 迁移（刚合并）。
- 设计约束：`docs/design/migration-plan.md` 笔记编辑行（视觉只动 CSS/壳/样式 props，不能为排版重建 editor；不能在祖先加 transform/contain）；`docs/ui-change-guide.md` L1 原语唯一 Button。

## 目标行为

1. **主工具条动作**（加粗/斜体/下划线/删除线/行内代码/链接/公式）：改为共享 `Button`（建议 `variant="ghost" size="icon"` 或等价紧凑 className），保留 `title`；**激活时**设 `aria-pressed={true}` 并有可见按下态（如 `bg-accent` / 与画布预览钮一致），未激活 `aria-pressed={false}`。
2. **块类型触发器**、**颜色 / 表情 / 插入** 触发器：改为 `Button`；打开下拉时可见打开/按下态（可用 `aria-expanded` + 背景，与现有 `Dropdown` open 回调对齐）。
3. **二级菜单行**：
   - 优先：块类型列表项、插入菜单项、色板行改用 `Button variant="ghost" size="sm"`（或 `buttonVariants`）并保留现有 onClick / 勾选 Check 图标行为；
   - 若密度被 Button 最小触控尺寸撑破气泡宽度：允许 `className` 收窄 padding，**但不得砍掉 focus-visible ring**；色板 swatch 格子可保持 compact，但每个可点格子须有可访问名称（title 或 aria-label）。
4. **分隔线 / 外壳**：`.organize-bubble-toolbar` 布局壳可保留；不要引入新 UI 库；不要把 bubble 挂到带 `transform`/`contain` 的新祖先。
5. **行为零回归**：所有 TipTap `chain().focus()…` 命令、链接/公式 `showPrompt`、上传/表格/引用回调签名与调用点不变；`BubbleToolbar` props 不变。
6. **可访问性**：每个主工具按钮有可访问名称（title 已有则保留；图标按钮须可读）；开关类有 `aria-pressed`；下拉触发器有 `aria-expanded`（若 Dropdown 尚未暴露，一并补上）。
7. **测试**：扩展或新增轻量单测/组件测（若仓库已有 bubble/editor 相关测则挂上去）至少覆盖：激活态 `aria-pressed`、某格式按钮仍调用 editor 命令（可用 mock editor）。既有 `editor-layout` / `block-interaction` / prose 等必须继续绿。若有 e2e 依赖旧 accessible name，**同步改测试**，不要弱化断言。

## 建议改动文件

- 必改：`apps/web/components/editor/bubble-toolbar.tsx`
- 可选：`apps/web/app/globals.css`（仅当需极少量 `.organize-bubble-toolbar` 与 Button 共存的密度补丁；优先 Tailwind + Button className）
- 可选测：`apps/web/components/editor/bubble-toolbar.test.tsx`（新建）或挂到既有 editor 测
- 一般不改：`tiptap-editor.tsx`（除非为传测便利的 data-testid）；不改 `block-command-menu.tsx` / `block-action-menu.tsx`（留给后续任务）

## 验收标准

- [ ] 选中笔记正文文字：浮动工具栏主按钮均为共享 `Button`（或 `buttonVariants`），焦点环与画布/侧栏一致。
- [ ] 加粗等开关：激活时 `aria-pressed="true"` 且可见按下态；再点取消后为 false。
- [ ] 块类型 / 颜色 / 表情 / 插入触发器为 Button，展开/收起不破坏选区与命令。
- [ ] 链接、公式、插入图片/附件/表格/引用行为与改前一致（命令与回调未改语义）。
- [ ] 未在编辑器祖先加 `transform`/`contain`；未重建 editor；未改 document JSON / blockId。
- [ ] `tsc` / `lint` / `vitest run` 本地全绿。
- [ ] 开 PR，CI 五项（verify / db-test / e2e-test / sw-e2e / collab-e2e）全绿后 squash 合并。

## 约束（硬）

- 只用现有 design tokens / 共享 `Button`；不引入新 UI 库。
- **不为排版重建 editor 实例**；不改 blockId / document JSON / revision / 队列 / 角色 RPC / ydoc 保存顺序。
- 不在编辑器/气泡祖先加 `transform` / `contain`（避免浮层或拖拽坐标偏移）。
- 保持现有 e2e 选择器；若改 accessible name 须同步测试。
- **不做**：斜杠菜单整页重设计、块左侧操作菜单、表格控件、协作光标、API/加载诚实性、画布、日历。
- 不 force push、不直推 master；不杀 3000/3200；不覆盖 clone。
- `PROGRESS.md` 仅本地；开 PR 后不推纯文档提交。额度约 3% 写本目录 `HANDOFF.md`。

## 推荐分支

`fix/notes-bubble-toolbar-unity`
