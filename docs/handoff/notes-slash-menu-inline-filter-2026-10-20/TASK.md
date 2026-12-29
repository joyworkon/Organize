# 笔记：斜杠菜单「行内输入即筛选」+ 最近使用 + 匹配高亮 + 快捷写法提示（notes-slash-menu-inline-filter-2026-10-20）

## 现状问题（看护勘察，执行 Agent 需自行核实）
- 在笔记里输入 `/` 后，`BlockCommandMenu`（`apps/web/components/editor/block-command-menu.tsx`）会把焦点抢到菜单自带的搜索框（`aria-label="筛选区块"`）。用户习惯（Notion/飞书）是直接在正文里接着打 `/h2`、`/表格`、`/todo` 来筛选，现在必须先把注意力转到菜单输入框；按 Esc 后文档里的光标位置也会丢。
- `extensions/slash-command.ts` 的 Suggestion 只实现了 `onStart`，没有 `onUpdate/onKeyDown/onExit`，所以正文里的查询词不会传给菜单。
- 菜单没有「最近使用」，常用的待办/标题每次都要找；匹配到的字没有高亮；只有标题项显示 `#` 快捷写法，列表/待办/引用/代码/分隔线等 Markdown 快捷写法不显示；无匹配时只有一行「没有匹配的区块」，继续乱打菜单也一直挂着。

## 目标行为
A. **行内筛选（由 `/` 唤出时）**：焦点留在编辑器，正文里 `/` 之后输入的字符就是查询词，菜单实时筛选（用现有 `commandMatches`，含拼音以外的中英文 keywords）；↑/↓ 移动高亮、Enter 执行、Tab 也可执行、Esc 关闭（关闭时保留用户已打的 `/xxx` 文本，光标不动）；删掉 `/` 或光标移出触发范围时菜单自动关闭。执行命令时删掉 `/查询词` 整段（顶层与嵌套两种场景都要正确，沿用/扩展 `resolveTriggerDeleteRange`，绝不能删到块里原有文字）。菜单位置跟随光标，靠近视口底部时向上翻（沿用 EditorPopover 现有定位逻辑）。
B. **⌘/ 唤出（clearTrigger=false）保持现状**：仍显示并聚焦菜单内搜索框，行为不变。由 `/` 唤出时可把顶部搜索框换成只读的「正在筛选：xxx」提示行，或隐藏；保留 `aria-label="筛选区块"` 的路径给 ⌘/ 用，同步改 `e2e/note-templates.spec.ts` 等依赖它的测试。
C. **无匹配自动收起**：查询词无任何匹配且用户又多打了 2 个字符（或打了空格）时自动关闭菜单，文本原样留在文档里。
D. **最近使用**：查询为空时在最上方显示「最近使用」分组（最多 5 个，localStorage 按用户本地保存，键名带 `organize:`前缀；AI 未配置/当前上下文不可用的命令不出现；嵌套上下文按 supportedContexts 过滤）。键盘顺序与视觉顺序一致。
E. **匹配高亮 + 快捷写法提示**：命中查询的标签文字用现有 token 加粗/高亮（`<mark>` 或 span，用现有颜色 token）；为有 Markdown 快捷写法的命令补 `shortcut` 提示（如无序 `-`、有序 `1.`、待办 `[]`、引用 `>`、代码 ` ``` `、分隔线 `---`，以实际 input rules 为准，没有的就不写）。

## 改哪些文件（预计）
- `apps/web/components/editor/extensions/slash-command.ts`（onUpdate/onKeyDown/onExit → 自定义事件或共享 store）
- `apps/web/components/editor/block-command-menu.tsx`、承接 `organize-editor-action` slash-menu 事件的宿主组件
- `apps/web/components/editor/block-commands.ts*`（shortcut 字段）、`slash-trigger.ts`
- 相关样式（globals.css 里 editor-menu-* 段）
- 测试：`block-command-menu.test.tsx`、`slash-trigger.test.ts`，新增最近使用/行内筛选测试；必要时补一个 e2e（在笔记里打 `/待办` 回车 → 变成待办块，`/` 文本被清掉）

## 验收标准
- 在笔记段落开头打 `/h2` 回车 → 变成二级标题，`/h2` 文本不残留；在已有文字的块里 `/` 唤出执行同样不删原文字。
- 打 `/` 后焦点仍在编辑器（document.activeElement 在 ProseMirror 内），↑↓Enter/Esc 生效；Esc 后 `/xxx` 保留。
- `/zzzz` 无匹配多打两个字后菜单自动消失。
- 用过「待办」「表格」后，再打 `/` 最上方「最近使用」有它们。
- ⌘/ 唤出的菜单与现在一致（有搜索框并聚焦）。
- 表格/列表内嵌套场景仍正常（R06：不支持的命令不消费触发文本）。
- tsc / lint / vitest 全过，CI 五项全绿。
