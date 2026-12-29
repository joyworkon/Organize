# 笔记：正文输入「:关键词」弹出 emoji 建议并插入

## 现状问题
- 笔记正文里想插 emoji 只能靠系统输入法或复制粘贴；标注块（Callout）图标选择器里虽有一份中英文关键词 emoji 表（`apps/web/lib/editor/callout-icons.ts`），但正文无法用。
- 已有 `[[`（#506）和 `@`（#520）页面链接触发器（`components/editor/extensions/page-link-trigger.ts` + `components/editor/page-link-menu.tsx`），交互模式成熟，可照抄。

## 目标行为
1. 正文中在行首或空白/标点之后输入 `:` 再跟至少 1 个字符（如 `:fire`、`:火`、`:赞`），弹出 emoji 建议浮层；`:` 后紧跟空格、或在 URL / 时间（如 `12:30`、`http://`）中间时不触发。代码块、行内代码、公式内不触发。
2. 浮层列出匹配的 emoji（emoji + 主关键词），关键词前缀匹配优先，最多约 8 项；匹配字符高亮（可复用 `highlight-match.tsx`）。
3. 键盘：↑/↓ 移动、Enter/Tab 插入、Esc 关闭并保留已输入文本；鼠标点击插入。插入时用该 emoji 替换 `:关键词` 整段。输入完整短码再敲 `:`（如 `:fire:`）直接替换为 emoji。
4. 无匹配时浮层不显示（不挡输入）。中文输入法组合输入期间（composition）不误触发。
5. 最近使用：记住最近插入的最多 8 个 emoji（localStorage，照 `slash-recent-commands.ts` 的风格），只输入 `:` 后接 1 字符匹配时最近使用的排前。
6. emoji 表：把 callout 那份表抽成共享的 `lib/editor/emoji-catalog.ts`（或扩充后被 callout 复用），扩到约 150–250 个常用 emoji，每个带中英文关键词；不引入任何 emoji 依赖。Callout 图标选择器行为保持不变（其现有 24 个选项和测试不应被破坏，可作为子集）。
7. 移动端/窄屏浮层不出屏；只读页面、历史预览不触发。

## 改哪些文件（参考）
- 新增 `apps/web/components/editor/extensions/emoji-trigger.ts`（参照 page-link-trigger.ts）
- 新增 `apps/web/components/editor/emoji-suggest-menu.tsx`（参照 page-link-menu.tsx 的定位/键盘/aria）
- 新增/改 `apps/web/lib/editor/emoji-catalog.ts`、`callout-icons.ts`
- 接线：`apps/web/components/editor/tiptap-editor.tsx`、`editor-extensions.ts`
- 样式如需：`apps/web/app/globals.css`（仅用现有 token）

## 验收标准
- 单测：触发判定（行首/空格后触发；`12:30`、`http://`、代码块内不触发）、匹配排序（前缀优先、中文关键词、最近使用）、`:fire:` 直替换、Esc 保留文本。
- e2e 至少 1 条：在笔记输入 `:fire` → 浮层出现 → Enter → 正文出现 🔥 且 `:fire` 被替换；Esc 关闭保留文本。
- 既有 `[[`/`@` 页面链接、斜杠菜单 e2e 回归通过。
- 浮层 `role="listbox"`，`aria-label="插入表情"`，选项 `role="option"`。
- tsc / lint / vitest 全过，CI 五项全绿后 squash 合并。
