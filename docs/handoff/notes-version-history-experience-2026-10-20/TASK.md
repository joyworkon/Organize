# notes-version-history-experience-2026-10-20 · 笔记版本历史：一条入口、可键盘浏览、看得出改了哪儿

## 用户能感受到的变化（目标）
在笔记列表卡片上点「历史」和在笔记页里开「版本历史」，看到的是同一套侧栏：一样的分组、一样的保留规则说明、一样的预览与恢复。浏览历史时可以用 ↑/↓ 逐版切换预览，Esc 退出；预览顶栏会告诉你「这一版与当前相比有 N 处不同」，并能一键跳到上一处/下一处改动。恢复、删除版本、把笔记移入垃圾箱都改用应用内统一的确认对话框，不再弹浏览器原生 confirm/alert。

## 现状问题（已在代码里核实）
1. **两套历史 UI 互相矛盾**：
   - `apps/web/components/notes/note-card.tsx`（约 L269）在笔记列表卡片「更多」里打开旧的 `components/notes/note-history-dialog.tsx`：走 `/api/notes/:id/versions`，说明文案是「最多保留 50 个」；而笔记页侧栏 `components/notes/note-history-panel.tsx` 的脚注是「7 天内每小时一版，更早每天一版，共保留 90 天；命名版本不会被清理」——同一功能两种说法。
   - 旧对话框没有预览，只能盲恢复；恢复/删除按钮 `opacity-0 group-hover:opacity-100`，触屏上根本看不到。
   - 旧对话框用原生 `confirm()` / `alert()`（L77、L93、L101、L106）。
2. **笔记页内恢复也用原生 confirm**：`app/(main)/notes/[id]/page.tsx` `restorePreviewVersion`（约 L1153）`window.confirm(...)`；同文件移入垃圾箱（约 L1297）也是 `window.confirm`；`app/(main)/notes/page.tsx` 单删/批量删（约 L473、L514）也是 `confirm()`。共享的 `showConfirm`（`components/ui/prompt-dialog.tsx`，支持 `destructive`）已存在却没用上。
3. **侧栏不能键盘浏览**：`NoteHistoryPanel` 的版本是一列 `<button>`，没有 ↑/↓ 切换、没有 Esc 退出预览；预览中当前版本也不会滚动到可见处。
4. **看不出改了多少、在哪**：`note-history-preview.tsx` 已用 `diffChangedKeys` 给不同的顶层块加 `.nv-changed` 高亮，但预览顶栏（page.tsx 约 L1803–1823 的 `note-history-banner`）只写「正在查看 X 的版本」，长文里找不到高亮在哪儿。
5. 侧栏头部按钮（`note-history-named-btn`、`note-history-close`、重试按钮）是裸 `<button>` + 自定义 CSS，和其它面板（评论/附件）用的共享 `Button` 不统一；侧栏里没有删除单个版本的入口（旧对话框有，API 也支持 DELETE `/api/notes/:id/versions/:versionId`）。

## 目标行为
A. **单一入口**：笔记卡片的「历史」改为打开该笔记页并直接展开版本历史侧栏（例如 `/notes/<id>?panel=history`，页面读到参数后调用现有 `openPanelExclusive("history")`，然后把参数从 URL 去掉，避免刷新反复打开）。删除 `note-history-dialog.tsx`（及其引用/测试），不再有第二套历史 UI。
B. **键盘浏览**：侧栏版本列表做 roving focus：↑/↓ 在版本间移动并立即预览（复用现有 `onSelect` 拉取内容），Home/End 到最新/最早，Enter 预览，Esc：在预览中先退出预览，再按一次关闭侧栏。当前预览项 `aria-current`/`aria-selected` 并自动 `scrollIntoView({block:"nearest"})`。版本列表加 `role="listbox"`/`option` 或等价可访问语义。快速连按时只采用最后一次请求结果（避免旧请求覆盖新预览）。
C. **改动导航**：预览顶栏显示「与当前相比 N 处不同」（N = `.nv-changed` 顶层块数；0 时显示「与当前内容相同」），并提供「上一处 / 下一处」按钮（共享 Button，ghost/sm），点一下平滑滚动到对应 `.nv-changed` 块并短暂强调（只用现有 token 色，不引入新颜色）。把改动计数逻辑抽成纯函数（可复用 `diffChangedKeys`）并补单测。
D. **统一确认**：恢复版本、删除版本、笔记页「移入垃圾箱」、列表页单删/批量删全部改用 `showConfirm`（删除类 `destructive: true`），失败提示走现有 toast，不再 `alert()`。
E. **侧栏删除版本**：在侧栏每个版本行提供删除（悬停显示 + 键盘可达 + 触屏可见，例如行尾一个始终可点的「…」或聚焦/激活时显示的删除按钮），调用现有 DELETE API；删掉当前预览中的版本时退出预览。只读/无编辑权限时不显示（按页面已有的 capabilities/可编辑判断来）。
F. **视觉统一**：侧栏头部「命名版本」「关闭」和重试按钮改用共享 `Button`（ghost/sm/icon），保留现有 class 名作为样式钩子或同步更新 CSS；样式只用现有设计 token（参考 `docs/design/tokens.json`、`migration-plan.md` 视觉/统一性章节）。

## 主要改动文件
- `apps/web/components/notes/note-history-panel.tsx`（键盘、删除、Button 统一）
- `apps/web/components/notes/note-history-preview.tsx`（改动计数/定位，可加 `onDiffCount` 回调或导出纯函数）
- `apps/web/app/(main)/notes/[id]/page.tsx`（`?panel=history` 入口、预览顶栏改动导航、Esc、showConfirm）
- `apps/web/app/(main)/notes/page.tsx`（删除确认改 showConfirm）
- `apps/web/components/notes/note-card.tsx`（历史改为跳转）
- 删除 `apps/web/components/notes/note-history-dialog.tsx`
- `apps/web/app/globals.css`（`.note-history*`、`.nv-changed` 强调态，仅用 token）
- 新增/更新测试：纯函数单测（改动计数、键盘下一项计算）、`note-history-panel` 组件测试（↑/↓/Esc/删除确认）、卡片历史跳转。

## 约束
- 不改 blockId / document JSON / revision / 保存队列 / 角色 RPC / ydoc 保存顺序；不改版本恢复 API 与 `flushDraftBeforeHistoryRestore` 的先保存后恢复顺序（只把 confirm 换成 showConfirm，顺序不变）。
- 不为排版重建 editor 实例；预览仍是静态 HTML。不在编辑器/画布祖先加 transform/contain。
- 不引入新 UI 库；只用现有 token 和共享组件。保持现有 e2e 选择器（必要时同步改测试）。
- 一个 PR 做完。

## 验收标准
- 列表卡片「历史」→ 打开笔记页且版本历史侧栏已展开；URL 参数随后被清掉；代码里不再有 `NoteHistoryDialog`。
- 侧栏 ↑/↓ 切换预览、Home/End、Esc 两段式退出均可用，有组件测试覆盖。
- 预览顶栏显示改动数并能跳上一处/下一处；纯函数有单测。
- notes 相关页面不再有 `confirm(` / `alert(` 原生调用（grep 验证）。
- 侧栏可删除版本（有确认），无编辑权限时不出现。
- 本地 `npx tsc --noEmit`、`npm run lint`、`npx vitest run` 全过；CI 五项全绿后 squash 合并。
