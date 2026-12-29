# 笔记：输入 `[[` 即弹出页面搜索，快速插入站内页面链接

## 现状问题
- 笔记正文里想链接到另一篇笔记，目前没有顺手的入口：编辑器只有 `/` 斜杠菜单（`components/editor/extensions/slash-command.ts`，`char: "/"`），没有 `[[`/页面提及类的行内触发；斜杠菜单里也没有「链接到页面」命令（`block-commands.ts` 只有「页面」=新建子页面）。
- 用户只能复制目标笔记 URL 再用链接浮层粘贴，慢且容易贴错。仓库已有站内链接的 href 约定与状态装饰（`lib/note-links.ts` 的 `internalLinkKey/internalLinkKeyFromHref`、`extensions/internal-link-state.ts`）和反向链接（`components/notes/backlinks.tsx`），但缺「找页面并插入」这一步。

## 目标行为
1. 在正文段落/标题/列表里输入 `[[`，在光标处弹出页面搜索浮层（视觉与斜杠菜单一致：同样的 popover 外观、键盘 ↑↓/Enter/Esc、鼠标悬停高亮）。
2. 继续输入的字符作为关键字实时过滤当前用户可访问的笔记（标题匹配，复用现有笔记列表/搜索 API 或 `note-search-dialog` 已有的数据来源，不新增后端接口、不改 RPC）。空关键字时展示最近访问/最近编辑的若干页面。每行显示页面图标（若有）、标题、所在分组/父页面等次要信息；匹配字高亮（可复用 `highlight-match.tsx`）。
3. 选中后：删除 `[[关键字` 文本，插入一个指向该笔记的站内链接（文本=目标标题，href 使用 `lib/note-links.ts` 已有约定，使其被 `internal-link-state` 正确装饰、被反向链接识别）。光标落在链接后并退出链接 mark，可继续输入。
4. 列表末尾提供「新建页面“关键字”」项：沿用现有新建子页面/新建笔记的流程创建，然后插入指向新页面的链接（若现有创建流程不便复用，可只做“无结果”空态提示，在 PR 中说明）。
5. 斜杠菜单新增「链接到页面」命令，执行后打开同一个页面搜索浮层。
6. 代码块、行内代码、公式内输入 `[[` 不触发；Esc 或光标移出后关闭并保留已输入文本；只读/无编辑权限时不触发。
7. 加载中、加载失败（可重试）、无结果都有清楚的状态，不要假装为空。

## 涉及文件（预估，以实际代码为准）
- 新增 `components/editor/extensions/page-link-trigger.ts`（基于现有 suggestion 机制，参考 slash-command.ts）
- 新增 `components/editor/page-link-menu.tsx`（浮层 UI，复用 block-command-menu / editor-popover 的样式与共享组件）
- `components/editor/editor-extensions.ts`、`block-commands.ts`（斜杠命令）、`tiptap-editor.tsx`（如需传入数据源）
- 对应 vitest 单测 + 一条 e2e（输入 `[[` → 过滤 → Enter 插入 → 链接可点击跳转）

## 约束
- 只用现有设计 token 和共享组件；不为排版重建 editor 实例；不改 blockId/document JSON 结构/revision/保存队列/角色 RPC/ydoc 保存顺序；不在编辑器祖先加 transform/contain；保持现有 e2e 选择器。
- 不新增依赖（@tiptap/suggestion 若已在依赖中可用）。

## 验收标准
- 输入 `[[会议` 能看到标题含“会议”的笔记，回车插入可点击的站内链接，刷新后仍在、反向链接面板能看到。
- 斜杠「链接到页面」可用；代码块内不触发；键盘全流程可用；移动端浮层不溢出视口。
- tsc / lint / vitest 全过，新增 e2e 通过；CI 五项全绿后 squash 合并。
