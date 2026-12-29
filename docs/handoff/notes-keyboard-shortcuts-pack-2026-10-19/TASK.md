# 任务：笔记编辑器键盘快捷键补齐（⌘D 创建副本 / ⌘⌥L 拷贝块链接）+ 多选操作条 + 帮助清单

> 执行 Agent：Codex（ChatGPT App CLI 0.163，模型 **gpt-6.1-sol**；若键盘守卫与编辑态/IME/多选冲突反复翻车，写 HANDOFF 建议换 **gpt-6-astra**）
> 难度：中（在既有 `createBlockKeydownHandlers` + `BlockMultiSelect` 上接线；抽出 duplicate/copyLink 纯逻辑；加一块多选浮动条；扩展全局帮助 `PAGE_SHORTCUTS`）
> 规划：Organize 接力看护 / 五狗；方向：**笔记** / 构思画布 / 日历 UX（用户可感知的快捷键与多选发现性，对齐画布 #463）

仓库：`/Users/k/Documents/ZCode/Organize`。基线：master（`3461f11` / 合并 #465 calendar-time-grid-drag-create，以 `git pull` 后最新为准）。只做下面这一件事，不要扩大范围。

## 现状问题（用户能感受到）

画布刚在 `#463` 补齐了全选/复制/缩放/速查面板。笔记编辑器侧快捷键滞后且**菜单在撒谎**：

1. **块操作菜单标了 `⌘D`「创建副本」、`⌘⌥L`「拷贝区块链接」**（`block-action-menu.tsx`），但按键**没有绑定**——只能点菜单。页面更多菜单里曾有过同类装饰快捷键，已因「未绑定」被测掉（见 `note-page-menu.test.tsx` 注释）；块菜单这边还在标。
2. **拖拽框选多块**后只有 Esc 清空、Del/Backspace 删除；没有可见操作条，也没有「创建副本」快捷键——用户不知道还能干嘛（对比画布多选有属性栏）。
3. **全局 `?` 帮助**里「笔记详情」只列了 `⌘S`（`global-hotkeys.tsx` `PAGE_SHORTCUTS`），真正可用的 `⌘/` 块菜单、`⌘F` 页内搜索、`/` 斜杠、多选 Del/Esc 全未出现，发现性差。

已接线、不要重做：`⌘S` 立即保存（笔记页）、`⌘/` 顶层块命令菜单、`⌘F` 页内搜索、斜杠 `/`、多选 Esc/Del（`block-multi-select.ts`）、标题行尾回车。

## 目标行为

### A. 真正绑上菜单已标注的快捷键

在 `createBlockKeydownHandlers`（或同层可单测工厂）扩展，**全部遵守现有守卫**：IME（`isComposing` / keyCode 229）不接管；只读/`editable === false` 不触发编辑类动作；有打开的编辑器对话框/菜单时让位（参考现有菜单关闭与 `hasOpenDialog` 若已有，否则至少不与斜杠/块菜单抢）。

1. **⌘/Ctrl+D**：`preventDefault`，创建当前顶层块副本。
   - 光标在正文：取 `$from.before(1)` 对应顶层块为目标（与 `⌘/` 同深度规则；嵌套 depth≠1 时 no-op 或提升到顶层——**优先与 `⌘/` 一致：depth≠1 直接忽略**，避免误复制整个列表容器）。
   - 若存在块多选（`getMultiSelectedBlocks` 非空）：按位置从下往上/或从大到小依次复制每个选中顶层块，**一次事务或一次可 ⌘Z 回退的连贯操作**更好；复制后选中新副本（能全选新副本最好，选中最后一个可接受）。
   - 复用现有 `duplicateBlock` 逻辑（`stripBlockIds` + `insertContentAt`）；**抽出**为 `block-utils.ts` 或新建 `block-shortcuts.ts` 导出函数，菜单与键盘共用，禁止两份拷贝。
   - 只读不触发。

2. **⌘⌥L / Ctrl+Alt+L**（Mac：meta+alt+L；Win/Linux：ctrl+alt+L）：拷贝当前顶层块深链 `…/notes/{noteId}#block-{id}`。
   - 需要 `noteId`：工厂 options 增加 `noteId`（或 `getNoteId`）；无 id 的块 no-op。
   - 剪贴板失败时复用菜单里的 `showPrompt` 降级（抽 `copyBlockDeepLink(noteId, blockId)`）。
   - 只读也可拷贝链接（不改文档）。

3. **菜单标注保持**：绑定后 `⌘D` / `⌘⌥L` 标注变为真实；非 Mac 菜单 `kbd` 可用 `Ctrl+D` / `Ctrl+Alt+L`（简单 `navigator.platform`/`userAgentData` 判断，SSR 安全默认 Mac 符号亦可接受，与画布 #463 一致即可）。

### B. 多选浮动操作条（发现性）

当 `blockSelectCount > 0` 时，在 `organize-editor-shell` **内**（不要加在 ProseMirror 祖先上 `transform`/`contain`）显示一条紧凑操作条：

- 文案：`已选 N 个块`
- 按钮（共享 `Button` ghost/sm）：**创建副本**（走与 ⌘D 相同逻辑）、**删除**（走现有多选 Delete 路径或等价事务）、**取消**（清空多选，等同 Esc）
- 可在按钮 `title` 上带快捷键提示（`⌘D` / `Del` / `Esc`）；`aria-label` 用中文全名
- 样式：现有 token（`bg-background/95`、`border`、`shadow-sm`、`rounded-md`），可参考 `batch-actions-bar.tsx` 的视觉密度，但**不要硬套**其「全选 checkbox / sticky top-14」列表语义；定位建议 shell 顶部或底部居中 `absolute`/`sticky`，不挡块手柄
- 手机窄屏：仍显示精简条（至少数量 + 取消）；创建副本/删除可保留

### C. 全局帮助清单对齐

更新 `apps/web/components/layout/global-hotkeys.tsx` 的 `PAGE_SHORTCUTS`「笔记详情」条目，至少包含：

| keys | desc |
|------|------|
| ⌘S / Ctrl+S | 立即保存 |
| ⌘/ / Ctrl+/ | 打开块命令菜单 |
| ⌘F / Ctrl+F | 页内搜索块 |
| ⌘D / Ctrl+D | 创建当前块（或多选块）副本 |
| ⌘⌥L / Ctrl+Alt+L | 拷贝区块链接 |
| / | 斜杠插入块 |
| Esc | 清空块多选 |
| Del / Backspace | 删除多选块 |

不要新建独立「笔记快捷键 Dialog」（全局 `?` 已有；画布因不在 PAGE_SHORTCUTS 才自建）。单测若有 `global-hotkeys.test.ts` 键位一致性校验，同步更新。

### D. 明确不做

- **不覆盖 ⌘A**：笔记里全选正文文字是合法编辑；与画布「防浏览器全选页面」不同。多选「全选所有顶层块」若以后要做，另开任务（Notion 式二次 ⌘A）。
- 不绑页面级「创建笔记副本 / 拷贝页面链接」（更多菜单已有点击入口，且曾去掉装饰快捷键）。
- 不改 slash 触发、bubble 工具栏、表格快捷键、演示模式键位、评论/建议对话框 Button 统一（另任务）。

## 要改的文件（预期）

- `apps/web/components/editor/block-interaction.ts`（扩展 `createBlockKeydownHandlers`）+ 现有 `block-interaction.test.ts`
- `apps/web/components/editor/block-utils.ts` 或新建 `apps/web/components/editor/block-shortcuts.ts`（`duplicateTopLevelBlock` / `duplicateBlocksAtPositions` / `copyBlockDeepLink` / `matchNoteEditorShortcut`）+ 单测
- `apps/web/components/editor/block-action-menu.tsx`（改用抽出的 duplicate/copyLink；可选平台相关 kbd 文案）
- `apps/web/components/editor/tiptap-editor.tsx`（传入 noteId；挂多选操作条；把手柄 tooltip 可补「⌘D 创建副本」一行若空间允许）
- 可新建 `apps/web/components/editor/block-multi-select-bar.tsx`（共享 Button）
- `apps/web/components/layout/global-hotkeys.tsx`（+ 若有 `global-hotkeys.test.ts`）
- `apps/web/components/editor/extensions/block-multi-select.ts` 仅当需要导出「删除选中」供操作条复用时做最小导出（不改删除语义）

## 验收标准

- [ ] 光标在顶层段落按 ⌘D：下方出现副本，新块有新 blockId；⌘Z 可撤销。
- [ ] 框选多块后按 ⌘D（或点操作条「创建副本」）：各块均有副本；只读不触发。
- [ ] ⌘⌥L 写入剪贴板深链（或降级 prompt）；只读可用。
- [ ] 多选时出现操作条；取消/删除/创建副本行为正确；Esc/Del 原行为保持。
- [ ] 全局 `?` →「笔记详情」列出上表快捷键。
- [ ] 块菜单 `⌘D`/`⌘⌥L` 与真实绑定一致；未改 document JSON schema / blockId 生成策略以外的存储格式。
- [ ] 单测覆盖：快捷键匹配（meta/ctrl、alt+L、IME 不匹配、depth≠1 的 D 忽略）、duplicate 去 id、多块复制。
- [ ] `tsc` / `lint` / `vitest run` 本地全绿；未改坏 e2e 选择器（若改 aria-label 须同步测试）。
- [ ] 开 PR，CI 五项全绿后 squash 合并。

## 约束（硬）

- 只用现有 design tokens / 共享 `Button`；不引入 hotkeys/UI 新依赖。
- **不为排版重建 editor**；不改 blockId 算法 / document JSON 结构 / revision / 队列 / 角色 RPC / ydoc 保存顺序。
- 不在编辑器/浮层祖先加 `transform` / `contain`。
- 保持现有 e2e 选择器。
- **不做**：API/加载诚实性、画布、日历、评论/建议 Button 大一统、⌘A 块全选、斜杠信息架构重做。
- 不 force push、不直推 master；不杀 3000/3200；不覆盖 clone。
- `PROGRESS.md` 仅本地；开 PR 后不推纯文档提交。额度约 3% 写本目录 `HANDOFF.md`。

## 推荐分支

`feat/notes-keyboard-shortcuts-pack`
