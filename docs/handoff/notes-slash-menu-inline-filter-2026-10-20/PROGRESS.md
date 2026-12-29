# PROGRESS — notes-slash-menu-inline-filter-2026-10-20

> 本文件只留本地，不提交。执行 Agent：ZCode 主会话（模型：GLM-5.3 / `claude-fable-5-1` 通道）。

## 0. 基线

- master@`544e820`（#490）已确认；分支 `feat/notes-slash-menu-inline-filter`。
- 工作区有大量其他会话遗留的 `docs/handoff/**` 改动与未跟踪文件，提交时只 `git add` 具体文件，禁止 `add -A`。

## 1. 勘察结论（已核实）

### 1.1 现状链路
- `extensions/slash-command.ts`：`Suggestion({ char: "/", allow: 仅 paragraph 且 "/" 前 ≤1 字符 })`，`render` 只实现 `onStart` → 派发 `organize-editor-action{type:"slash-menu", pos(块位置), range("/" 范围), nested, point}`。没有 `onUpdate/onKeyDown/onExit`，正文里 "/" 后继续输入的字符不会传给菜单。
- 宿主 `tiptap-editor.tsx:672-762` 的 `organize-editor-action` 处理器收到 `slash-menu` → `setCommandMenu({pos, point, slash:true, nested, range})`；`:1513` 渲染 `<BlockCommandMenu clearTrigger={Boolean(slash)} …/>`。`closeMenus` = 清状态 + `editor.commands.focus()`。
- `block-command-menu.tsx`：挂载即 `inputRef.focus()`（抢焦点）；`query` 为菜单内部 state；`handleClose` 在 slash 模式下会**删掉触发符**（顶层：块内容恰为 "/" 时删；嵌套：range 文本以 "/" 开头时删）——与目标「Esc 保留 /xxx」冲突，需去掉。`execute`：顶层 `clearTriggerText()`（走 `resolveTriggerDeleteRange`，优先删 range）→ `command.run(editor,pos)`；嵌套走 `executeNestedCommand`（R06：unsupported 不动文档）。
- `editor-popover.tsx`：document 级 `pointerdown` 外点关闭、`keydown Escape` 关闭；`useLayoutEffect([point])` 定位，`spaceBelow < 240 && spaceAbove > spaceBelow` 时向上翻；滚动（捕获）关闭，挂载 200ms 宽限。**point 变化会重新定位**，可直接复用。
- `createBlockKeydownHandlers`（editorProps.handleKeyDown，先于插件执行）：`isMenuOpen()` 为真时直接返回 false（放行），IME 组合态放行；⌘/ 仅顶层块触发 `onOpenCommandMenu(pos, point)` → `setCommandMenu({pos, point})`（无 slash）。
- `hasOpenDialog()` 会把 `[role="listbox"]` 当弹层 → 菜单打开时全局热键让位（现状即如此）。

### 1.2 `@tiptap/suggestion@2.27.2` 机制（读源码）
- 插件 state 每个事务重算：光标在匹配范围内且 `allow` 为真则 active；`range` 覆盖 `/查询词` 全段，`query` 为 "/" 之后文本。正则排除空白，**打空格即失活**（onExit）。
- view.update 是 `async`：`onStart/onUpdate` 在 `await items()` 之后（microtask 延迟）；仅 `onExit` 时同步。
- `handleKeyDown` 仅 active 时调用 `render().onKeyDown({view,event,range})`，返回 true 则 PM `preventDefault`（不 stopPropagation，document 监听仍可收到）。
- 装饰 `span.suggestion` 当前无 CSS（无视觉冲突）。

### 1.3 Markdown input rules（以 node_modules 实际正则为准）
| 命令 | 规则 | shortcut |
|---|---|---|
| 标题 1–4 | `#`×n + 空格 | 已有 `#…` |
| 项目符号列表 | `^\s*([-+*])\s$` | `-` |
| 编号列表 | `^(\d+)\.\s$` | `1.` |
| 待办列表 | `^\s*(\[([( \|x])?\])\s$` | `[]` |
| 引用 | `^\s*>\s$` | `>` |
| 代码块 | `` ^```([a-z]+)?[\s\n]$ `` | `` ``` `` |
| 分隔线 | `^(?:---\|—-\|___\s\|\*\*\*\s)$` | `---` |
| 标注/折叠/分栏/表格等 | 无 input rule | 不写 |

`block-action-menu.tsx:282`「转换成」子菜单同样渲染 `command.shortcut` 为 `<kbd>`，新增 shortcut 会在那里一并显示（语义一致，接受）。

### 1.4 设计 token / 样式
- 现有高亮样式：`command-palette.tsx` 用 `bg-primary/15 text-primary-text font-medium` 的 `<mark>`；`.note-search-snippet mark { background: hsl(var(--primary)/.12); color: inherit; border-radius: 3px }`。本任务在 `.editor-menu-scroll button strong mark` 复用后者（primary/.12），不新增 token。
- 菜单结构类：`.editor-menu-search / -scroll / -group / -label / -empty`，`kbd` 已有样式。新增 `.editor-menu-filter-hint`（只读提示行）仅用 `--muted-foreground / --foreground / --border` 变量。
- 手机 ≤767px：`.editor-popover` 被钉在底部（`mobile` 规则），不受影响。

### 1.5 测试与 e2e 依赖
- `block-command-menu.test.tsx`（5 例）：全部走 ⌘/ 语义（无 `clearTrigger`），依赖 `document.querySelector("input")`、`[aria-label="清空"]`、`.editor-menu-close`——保持。
- `e2e/note-templates.spec.ts:22-24`：`ControlOrMeta+/` → `getByLabel("筛选区块").fill("标题 1")` → 点 option。⌘/ 路径不变，无需改。
- `block-command-contexts.test.ts` 固定 supportedContexts 与 executeNestedCommand 一致性，加 shortcut 不影响。
- CI lint 命令：`npx next lint --dir lib --dir components --dir app --max-warnings 0`；e2e 用 mock 构建 + `next start -p 3100`。

## 2. 设计决策

1. **事件总线不变**：仍用 `organize-editor-action` CustomEvent（不引入 store）。新增三种 type：
   - `slash-menu-update { query, range, point? }`（onUpdate）→ 宿主函数式 `setCommandMenu(cur => cur?.slash ? {...cur, query, range, point} : cur)`——**菜单已关闭（Esc/无匹配/滚动）时不重开**，与 Notion 一致：关闭后需删掉 "/" 重打才再出现。
   - `slash-menu-exit`（onExit）→ 宿主 `setCommandMenu(cur => cur?.slash ? null : cur)`。
   - `slash-menu-key { key }`（onKeyDown，`cancelable:true`）：扩展只对 ArrowUp/ArrowDown/Enter/Tab 询问；**由挂载中的行内菜单在 document 上监听并 `preventDefault()` 表示消费**，扩展据 `dispatchEvent` 返回值决定是否返回 true 吞掉编辑器默认行为。菜单未挂载（已 Esc）→ 无人消费 → Enter 正常分段。IME 组合态（`isComposing || keyCode 229`）一律不询问、不吞。
   - 菜单监听时校验 `event.target === editor.view.dom`，避免页面上其他编辑器实例串扰。
2. **菜单模式**：新增 `inline` prop（宿主传 `Boolean(commandMenu.slash)`），`query` prop 为外部查询词。`inline` 时：不渲染/不聚焦搜索框，顶部换成只读 `role="status"` 提示行（空查询：「输入以筛选 · ↑↓ 选择 · ↵ 执行」；有查询：「正在筛选：xxx」）；⌘/ 路径（无 inline）完全不变，保留 `aria-label="筛选区块"`。
3. **关闭不删文本**：`handleClose` 去掉删触发符逻辑（Esc / 点外 / 「关闭菜单」都保留 `/xxx`，光标不动）。只有 `execute` 才删 `/查询词`。
4. **删除安全**：`resolveTriggerDeleteRange` 增加范围必须落在块内容区 `[blockPos+1, blockPos+nodeSize-1]` 的校验，越界返回 null；菜单删除前再校验 `textBetween(range)` 以 "/" 开头。嵌套同样校验后用 range 删。
5. **无匹配自动收起（C）**：菜单内 ref 记录首次无匹配时的 query 长度，再多打 ≥2 字符或出现空白即 `onClose()`；空格实际由 suggestion 失活 → onExit 关闭。无匹配时 Enter/Tab/方向键不消费（Enter 正常分段）。
6. **最近使用（D）**：新模块 `slash-recent-commands.ts`，key `organize:slash-recent-commands:v1`，最多 5 个 id，最近在前、去重；读写 try/catch。菜单挂载时读取；`execute` 成功（顶层 run / 嵌套 handled）后记录。空查询时置顶「最近使用」分组，候选 = 当前上下文可用 ∧ 非（requiresAI 且 aiAvailable===false），且从下方分类中去重，保证键盘顺序 = 视觉顺序（options 由分组扁平化得出）。
7. **高亮（E）**：`highlightMatch(label, query)` 仅在 label 含查询子串时包 `<mark>`；两种模式共用。shortcut 按 §1.3 补齐。
8. **范围约束**：不改 blockId/JSON/保存/角色/ydoc；不改 editor 实例构建；不动 ⌘/；不新增 UI 库；只用 Button/EditorPopover/现有 token；不加 transform/contain。

## 3. 执行记录

- [x] 勘察（§1）
- [x] 实现 A–E（§2 全部落地）：
  - `extensions/slash-command.ts`：事件合同 + onUpdate/onKeyDown/onExit；IME 不询问不吞
  - `block-interaction.ts`：`OpenMenuState.query`
  - `slash-recent-commands.ts`（新）、`highlight-match.tsx`（新）
  - `slash-trigger.ts`：块内容区边界校验 + `isSlashTriggerText`
  - `block-commands.ts`：shortcut `-` / `1.` / `[]` / `>` / ```` ``` ```` / `---`
  - `block-command-menu.tsx`：inline 模式（提示行/无输入框）、document 级 slash-menu-key 消费、无匹配自动收起、最近使用分组、高亮、关闭不删文本、执行前双重校验
  - `tiptap-editor.tsx`：slash-menu-update/slash-menu-exit 接线 + inline/query 透传
  - `globals.css`：`.editor-menu-filter-hint`、`strong mark` 高亮（复用 primary/.12）
- [x] 测试：`block-command-menu.test.tsx`（14 例，含行内/最近使用/自动收起）、`slash-recent-commands.test.ts`（3）、`slash-trigger.test.ts`（+3）、`highlight-match.test.tsx`（2）、`extensions/slash-command.test.ts`（7，真实 Editor 集成）
- [x] 本地验证：tsc ✅、`next lint --max-warnings 0` ✅、`vitest run` 全量 386 文件 / 3203 用例 ✅
- [x] e2e：`note-slash-menu.spec.ts` 新增（本地 mock 构建 + 3100 端口实跑通过）；`note-templates.spec.ts`（⌘/ 回归）实跑通过
- [x] 实机截图自查：最近使用分组/提示行/高亮/kbd 均正常；inline 与 ⌘/ 弹层几何逐像素一致（top 326/bottom 848/h 520，视口内完整）
- [ ] PR / CI / 合并（见 §4）

## 4. 完成报告（合并后回填）

- **PR**：[#491](https://github.com/joyworkon/Organize/pull/491)，squash 合并提交 `c618c1c`（master，2026-10-20）。本地/远程特性分支均已删除，master 已同步。
- **CI**：五项全绿（verify 4m18s / db-test 1m31s / e2e-test 9m45s / sw-e2e 4m24s / collab-e2e 10m8s），无重试、无修复轮次。
- **用户能感受到的变化**：
  1. 笔记里打 `/` 后焦点留在正文，`/` 后继续输入即筛选（中英文 keywords）；↑/↓ 移动、Enter/Tab 执行、Esc 关闭且 `/xxx` 保留、光标不动；删掉 `/` / 光标移出 / 打空格自动关闭。
  2. 执行时只精确删除 `/查询词`：段落开头与已有文字的块、顶层与嵌套（表格/列表内）都不误删原有文字（R06 不支持的命令仍不消费触发文本）。
  3. 空查询时最上方出现「最近使用」（≤5 个，`organize:slash-recent-commands:v1` 本地保存；按上下文与 AI 配置过滤；键盘顺序=视觉顺序）。
  4. 命中文字高亮（primary/.12 淡底 mark）；列表/编号/待办/引用/代码块/分隔线补齐 Markdown 快捷写法 kbd 提示（以实际 input rules 为准）。
  5. 无匹配后再多打 2 字符（或空格）菜单自动收起，文本原样保留。
  6. ⌘/ 唤出行为不变（搜索框仍在并聚焦，`note-templates.spec.ts` 原样通过）。
- **改动文件**（15 个，+954/−147）：`components/editor/{block-command-menu,block-commands,block-interaction,slash-trigger,tiptap-editor}.ts(x)`、`extensions/slash-command.ts`、新增 `slash-recent-commands.ts` / `highlight-match.tsx` 及三个测试文件、`app/globals.css`（提示行 + mark 样式）、新增 `e2e/note-slash-menu.spec.ts`。
- **测试数**：全量 vitest 386 文件 / 3205 例（本 PR 新增 29 例：菜单 14 + 扩展集成 7 + 最近使用 3 + 删除范围 +3 + 高亮 2）；e2e 新增 1 条并本地实跑通过。
- **所用模型**：ZCode 主会话，GLM-5.3（account:bigmodel-individual-coding-plan/GLM-5.3）。
- **遗留问题 / 已知边界**：
  - 菜单被 Esc/无匹配/滚动关闭后，继续输入不会重开（须删掉 `/` 重打）——有意与 Notion 一致，宿主 `slash-menu-update` 只更新已打开的菜单。
  - 光标在视口边缘继续输入若引发页面滚动，菜单按 EditorPopover 既有逻辑关闭（未新增跟随滚动重定位，沿用原定位合同）。
  - 最近使用按浏览器本地保存（非按账号隔离）；多设备不同步。
  - 行内模式下高亮只覆盖 label 内命中（靠 keywords/description 命中的项不高亮），与命令面板一致。
