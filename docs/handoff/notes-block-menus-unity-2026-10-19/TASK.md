# 任务：笔记斜杠菜单 + 块操作菜单与设计系统 Button 统一

> 执行 Agent：Codex（ChatGPT App CLI 0.163，模型 **gpt-6.1-sol**）
> 难度：中（`block-command-menu` + `block-action-menu` 大量自制 button → 共享 `Button`；激活/危险/禁用态；不动 TipTap 命令与定位）
> 规划：Organize 接力看护 / 五狗；方向：**笔记** / 构思画布 / 日历 UX（用户可感知的编辑菜单统一）

仓库：`/Users/k/Documents/ZCode/Organize`。基线：master（刚合并画布快捷键 `#463` / `bd7972b`，以 `git pull` 后的最新 master 为准）。只做下面这一件事，不要扩大范围。

## 当前问题（用户能感受到）

笔记正文里有两套高频菜单仍是**自制**原生 `<button>`，没有走全站共享的 `Button`（`@/components/ui/button`）：

1. **斜杠 / 块命令菜单**（`/` 或 ⌘/）：`block-command-menu.tsx` —— 命令行、清空搜索、关闭菜单全是原生 button。
2. **块左侧操作菜单**（块手柄 / 更多）：`block-action-menu.tsx` —— `Action` 行、转换子菜单、色板、列表样式、技能列表全是原生 button（含 `danger` / `is-active` class）。

对比：选区浮动工具栏刚在 `#461` 统一到共享 `Button`（`aria-pressed`、焦点环）；画布 chrome 在 `#460` 也已统一。用户在笔记里敲斜杠插块、或点块菜单改类型/颜色时，菜单看起来仍像「另一套产品」：

- 焦点环不统一：`.editor-menu-scroll button` 自定义 hover，没有 `focus-visible:ring`，键盘 Tab 几乎看不见焦点。
- 激活态（列表样式当前项、斜杠当前高亮）靠 `is-active` / 本地 class，没有 `aria-pressed` / `aria-current`。
- 危险操作「删除」靠 `.danger` 自定义色，与共享 `Button variant="destructive"`（或 ghost+destructive 文案）不一致。
- 斜杠菜单 AI 未配置时的禁用态是本地逻辑；需保留禁用并让共享 Button 的 `disabled` 样式生效。

**不做**：重建 editor 实例、改 blockId/document JSON/revision/队列/角色 RPC/ydoc、改 slash 触发算法 / `slash-trigger` 语义、改 `EditorPopover` 定位坐标系、bubble 工具栏（已做）、表格控件、画布、日历、API/加载诚实性。

代码锚点（实盘）：

- `apps/web/components/editor/block-command-menu.tsx`（约 208 行）：搜索清空、命令行 button、关闭菜单。
- `apps/web/components/editor/block-action-menu.tsx`（约 491 行）：`Action` 组件、转换/色板/列表/技能子视图内 button。
- 挂载：`apps/web/components/editor/tiptap-editor.tsx` 引用上述菜单。
- 样式：`apps/web/app/globals.css` 中 `.editor-menu-scroll button`、`.block-action-popover`、`.editor-menu-close` 等（可少量密度补丁，优先 Button className）。
- 共享：`apps/web/components/ui/button.tsx`（ghost / sm / icon；destructive；参考 `#461` bubble、`#460` canvas）。
- 设计约束：`docs/design/migration-plan.md` 笔记编辑行；`docs/ui-change-guide.md` L1 原语唯一 Button。

## 目标行为

1. **斜杠菜单命令行**：每条命令改为共享 `Button`（建议 `variant="ghost" size="sm"` 或 `buttonVariants` + 收窄 className），保留图标 / 标签 / 描述 / 快捷键展示与 `onClick` / 键盘上下选择语义；当前高亮项可见按下态，并设 `aria-current="true"`（或等价 `data-active` + 可读名称）；AI 不可用时 `disabled`。
2. **斜杠菜单控件**：清空搜索、关闭菜单改为 `Button`（icon/ghost）；关闭仍响应 Esc（既有逻辑保留）。
3. **块操作菜单主列表**：`Action` 改为基于共享 `Button`；普通项 ghost；**删除**用 destructive 或 ghost+危险可见样式且保留确认/立即删除的既有行为；有 `active` 时 `aria-pressed` 或可见按下态。
4. **块操作子视图**（转换目标、文字/背景色、列表格式、技能）：行按钮同样改 `Button`；色板 swatch 可保持紧凑格子，但每个可点项须有可访问名称（title 或 aria-label）；当前列表样式项有可见选中态。
5. **密度**：若 Button 最小触控尺寸撑破菜单宽度，允许 `className` 收窄 padding/`min-h`，**但不得砍掉 focus-visible ring**。
6. **行为零回归**：所有 `finish(() => …)` / `executeNestedCommand` / `skill.run` / 转换预览 / 搜索过滤 / 键盘导航（上下、Enter、Esc）不变；`EditorPopover` props 与定位不变；不改 slash 触发范围删除逻辑。
7. **空态文案**：保留现有「没有已启用的笔记技能」「结构化区块不能直接转换」等；不必强行换成 EmptyState 组件（本任务焦点是按钮统一）。
8. **测试**：新增或扩展轻量组件测，至少覆盖：斜杠某命令仍触发 run（mock editor）、块菜单删除/转换仍调用既有函数、激活/禁用可访问属性。既有 `slash-trigger` / editor-layout / block-interaction 等必须继续绿。

## 建议改动文件

- 必改：`apps/web/components/editor/block-command-menu.tsx`
- 必改：`apps/web/components/editor/block-action-menu.tsx`
- 可选：`apps/web/app/globals.css`（仅当需与 Button 共存的密度补丁；删掉与 Button 冲突的旧 `button` 强制样式时要小心，只收窄选择器到未迁移区域或改为配合 Button）
- 可选测：`apps/web/components/editor/block-command-menu.test.tsx`、`block-action-menu.test.tsx`（新建）
- 一般不改：`tiptap-editor.tsx`、`slash-trigger.ts`、`block-commands.ts`、`editor-popover.tsx`（除非为测便利的 data-testid）

## 验收标准

- [ ] `/` 打开斜杠菜单：命令行与清空/关闭均为共享 `Button`（或 `buttonVariants`），焦点环与 bubble/画布一致。
- [ ] 键盘上下选择 + Enter 插入块行为与改前一致；AI 禁用命令不可点。
- [ ] 块操作菜单主列表与子菜单行均为 `Button`；删除为危险样式；列表当前样式有可见选中态。
- [ ] 转换预览、色板、技能执行语义不变；未改 document JSON / blockId。
- [ ] 未在编辑器/菜单祖先加 `transform`/`contain`；未重建 editor。
- [ ] `tsc` / `lint` / `vitest run` 本地全绿。
- [ ] 开 PR，CI 五项（verify / db-test / e2e-test / sw-e2e / collab-e2e）全绿后 squash 合并。

## 约束（硬）

- 只用现有 design tokens / 共享 `Button`；不引入新 UI 库。
- **不为排版重建 editor 实例**；不改 blockId / document JSON / revision / 队列 / 角色 RPC / ydoc 保存顺序。
- 不在编辑器/浮层祖先加 `transform` / `contain`。
- 保持现有 e2e 选择器；若改 accessible name 须同步测试。
- **不做**：bubble 工具栏、表格控件、协作光标、API/加载诚实性、画布、日历、整页斜杠信息架构重做。
- 不 force push、不直推 master；不杀 3000/3200；不覆盖 clone。
- `PROGRESS.md` 仅本地；开 PR 后不推纯文档提交。额度约 3% 写本目录 `HANDOFF.md`。

## 推荐分支

`fix/notes-block-menus-unity`
