# 任务：笔记正文 @ 提及——搜索页面并插入站内链接

方向：笔记编辑体验（2026-10-19 起：功能 / 界面统一 / 用户体验；重点 笔记 / 画布 / 日历）。
上一任务：画布内查找并定位选区（PR #519 → master `3310a4e`）。本轮轮到**笔记**。

## 用户能感受到的变化（目标）
在笔记正文里输入 **`@`**，弹出与 `[[` 相同风格的页面搜索浮层：可搜最近编辑 / 标题匹配、键盘上下选择、Enter 插入、Esc 关闭；选中后插入**普通站内链接**（标题文字 + `/notes/<id>`），可 ⌘/Ctrl 点击跳转。不熟悉 `[[` 的用户也能像 Notion 一样用 `@` 链到其它笔记；也可「新建页面」后立刻插入链接。

## 现状问题（已查代码，执行者须复核）
1. **只有 `[[` 能唤起页面链接选择器**：`extensions/page-link-trigger.ts` 的 Suggestion `char: "[["`，`PageLinkMenu` 只听 `organize-page-link`。仓库内**没有** `char: "@"` / Mention 扩展 / `@` 触发器（`rg` 于 `components/editor` + `lib/editor` 为空）。
2. **插入合同绑死 `[[` 前缀**：`insertPageLink` 要求 `text.startsWith("[[")`，无法直接复用于 `@query`。
3. **斜杠「链接到页面」仍写入 `[[` 再开浮层**（`block-commands.ts` id `page-link`）——保留；本任务是补第二条、更直觉的入口，不替换 `[[`。
4. **不做真正的「人」提及**：无 collaborator mention 节点、无通知、不改 document JSON / 新 mark。协作通知属后续；本轮只做**页面** @ 链接（与 #506 同一存储形态）。

代码锚点：
- `apps/web/components/editor/extensions/page-link-trigger.ts`（`[[` Suggestion + `insertPageLink`）
- `apps/web/components/editor/extensions/page-link-trigger.test.ts`
- `apps/web/components/editor/page-link-menu.tsx`（浮层 UI + `searchLinkPages`）
- `apps/web/components/editor/page-link-menu.test.tsx`
- `apps/web/components/editor/editor-extensions.ts`（注册 `PageLinkTrigger`）
- `apps/web/components/editor/tiptap-editor.tsx`（挂 `PageLinkMenu`）
- `apps/web/components/editor/block-commands.ts`（`page-link` 斜杠，勿破坏）
- `apps/web/e2e/note-page-link-picker.spec.ts`（`[[` / 斜杠回归）

## 目标行为

### A. `@` 触发浮层
- 在可编辑段落 / 标题内，光标前输入 `@`（建议：行首或空白后；**不要**在单词中间、`[[` 查询中、code mark、代码块、公式、只读模式触发）。
- 打开与 `[[` **同一** `.page-link-popover`（复用 `PageLinkMenu` / `searchLinkPages`）：空查询显示「最近编辑」；输入后 ilike 标题；高亮匹配；可「新建页面“…”」。
- 键盘：↑↓ / Enter / Esc / Tab（若 `[[` 已支持则对齐）；IME composing / keyCode 229 不误选。
- Esc 或失焦：关闭浮层，**保留**已输入的 `@` 与查询字（对齐 `[[` Esc 行为）；用户可继续当普通文本或删掉。

### B. 插入形态（与 `[[` 一致，零 schema 变更）
- 选中页面或新建成功后：删除触发范围（`@` + 查询字，或等价 range），插入  
  `text` + `marks: [{ type: "link", attrs: { href: "/notes/<id>" } }]`，然后 unset link mark 以免后续键入继承下划线链接。
- **禁止**新增 mention 节点 / 自定义 mark / 改 UniqueID / 改 notes.content 字段名。
- 插入后光标在链接后；继续输入为普通文本；⌘Z 可撤销整次插入。
- `insertPageLink` 宜泛化为同时接受 `[[` 与 `@` 前缀（或拆 `insertPageLinkFromTrigger(editor, range, note, trigger)`），单测钉住两种前缀；无效 range / 只读 / 已销毁 editor 返回 false。

### C. 与现有入口共存
- `[[` 行为、斜杠「链接到页面」、e2e `note-page-link-picker.spec.ts` **全部保持通过**。
- `@` 与 `[[` 不同时激活；若实现上共用一个 plugin，须保证两种 char 的 range/query 互不串。
- 邮件地址：输入 `name@` 若落在「非空白前缀」规则下应**不**弹层（PROGRESS 写清 `allowedPrefixes` / `findSuggestionMatch` 规则）。
- 链接悬停卡（`link-hover-card`）、失效内链装饰（`internal-link-state`）自动覆盖新插入的 `/notes/...` 链接，无需另做。

### D. 不要做
- 不做人 / 协作成员提及、@通知、评论 @、任务 @。
- 不改 blockId、document JSON 字段名、revision、保存队列、角色 RPC、ydoc 顺序。
- 不在编辑器祖先加 `transform` / `contain`。
- 不重做 slash 菜单、气泡工具栏、画布/日历。
- 不引入 `@tiptap/extension-mention`（除非只当 Suggestion 宿主且**不**改 schema——优先扩展现有 `page-link-trigger` 模式，零新依赖更稳）。

## 涉及文件（预估）
- `extensions/page-link-trigger.ts`（+ 测试）：`@` Suggestion 与插入泛化；或同目录新增薄封装但须共用事件/插入
- `page-link-menu.tsx` / 测试：若事件 detail 增加 `trigger: "at" | "wiki"`，UI 文案可微调用「链接到页面」（保持 listbox 名稳定）
- `editor-extensions.ts`：若拆成第二 Extension，在此注册
- `e2e`：扩展 `note-page-link-picker.spec.ts` 或新增 `note-at-mention-page-picker.spec.ts`——至少 1 条：输入 `@` → 搜索 → Enter 插入 `a[href="/notes/..."]` → 无残留 `@`；另测 Esc 保留 `@`、空白前缀规则、与既有 `[[` 用例不打架
- 一般**不必**改 `globals.css`（复用 `.page-link-popover`）

## 约束
- 只用现有设计 token 与共享 `Button` / `EditorPopover` / `@/components/icons`；零新依赖。
- 保持现有 e2e 选择器（`.page-link-popover`、`listbox[name="链接到页面"]`、`.tiptap.organize-editor`）；改 aria 须同步测试。
- 不杀 3000/3200；PROGRESS/TASK/PROMPT 只留本地不提交。

## 验收
1. 正文输入 `@`（合法上下文）出现页面链接浮层；选页或新建后插入站内 link mark；无 `@` 残留。
2. `[[` 与斜杠「链接到页面」回归仍过；只读 / code / 非法前缀不弹层。
3. Esc 关闭后 `@查询` 仍在文档中；⌘Z 可撤销插入。
4. tsc / lint（零警告）/ vitest 全过；相关 e2e 过。
5. PR 描述先写用户能感受到的变化；CI 五项全绿后 squash 合并。
