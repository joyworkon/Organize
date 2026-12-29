# 任务：笔记侧栏树——行内操作、右键菜单、拖放嵌套、展开记忆（notes-sidebar-tree-actions）

基线：master `d6dc3ab`（含 #468）。执行 Agent：Kimi K3Max。

## 现状问题（已勘察）
`apps/web/components/layout/sidebar.tsx` 的 `SidebarNoteTree`（约 L954–1079）每行只有「展开箭头 + 链接」：
1. **没有任何行内操作**：想在某篇笔记下新建子页面、重命名、移动、删除，都得先打开笔记或回到 /notes 列表。Notion 类产品的侧栏树悬停时会出现「+」和「⋯」。
2. **没有右键菜单**：笔记卡片（`components/notes/note-card.tsx` L470–566）已经用 `ListItemContextMenu`（`components/context-menu/context-menu-list.tsx`）有完整右键菜单，侧栏树却没有，行为不统一。
3. **拖拽只能拖到分组**：行上 `onDragStart` 只写 `NOTE_DRAG_MIME`，只有分组标题接收 drop（L915–928）。不能把一篇笔记拖到另一篇上变成它的子页面。
4. **展开状态不记忆**：`collapsedIds` 只在内存里，刷新或切页就全部重置；当前打开的笔记若在折叠的父级下面，侧栏里看不到它被选中。
5. 行样式：高亮态/悬停态与侧栏其它导航项基本一致，但没有键盘焦点可见样式（focus-visible ring）。

## 目标行为
A. **悬停行内操作**：鼠标悬停（或键盘聚焦）笔记行时，行右侧淡入两个小图标按钮（用共享 `Button` variant="ghost" size icon 尺寸，h-6 w-6）：
   - 「+」新建子页面：调用现有 `createNewNote(supabase, { parent_note_id: note.id, expectedUserId })`（`lib/notes/create-note.ts`），成功后自动展开该父级并跳转新页面；失败用现有 toast / `describeCreateNoteResult` 文案提示。
   - 「⋯」更多：打开与右键相同的菜单。
   - 按钮不悬停时 `opacity-0`，`group-hover:opacity-100 focus-visible:opacity-100`；当前行处于活动态时保持可见。触屏（无 hover）下按钮常显或通过长按右键菜单可达，二选一并在 PR 写明。
B. **右键 / 更多菜单**（复用 `ListItemContextMenu` 或 `components/ui/dropdown-menu.tsx`、`context-menu.tsx` 现有组件，不新造）：
   打开、新建子页面、重命名、移动到…、复制链接、移到回收站/删除（危险样式，与 note-card 一致）。
   - 重命名：优先行内输入框（回车保存、Esc 取消、失焦保存），也可复用 `showPrompt`（sidebar.tsx L332 已有用法）；走笔记现有的标题更新路径（查 note-card / notes 页面怎么改标题，复用同一函数/接口，不新写 SQL）。
   - 移动到…：复用 `components/notes/note-move-dialog.tsx`（看 `app/(main)/notes/page.tsx` 怎么接）。
   - 删除：复用 note-card 现有删除/回收站逻辑与确认弹窗；删的是当前打开的笔记时跳回 /notes。
   - 菜单项与 note-card 菜单文案、图标、顺序尽量一致。
   - 无权限（共享来的只读笔记等）时相应项禁用，与 note-card 判断一致；查不到权限信息就只给打开/复制链接。
C. **拖放嵌套**：把笔记行拖到另一笔记行上：
   - 行中间区域 drop → 成为该笔记子页面（高亮 `bg-primary/10 ring-1 ring-primary`，与分组 drop 高亮一致）。
   - 禁止拖到自己或自己的后代（用 `lib/notes/tree.ts` 的 `getParentCandidates` 或同等逻辑），非法目标不显示高亮、drop 无效。
   - 修改 parent 走与「移动到…」对话框相同的保存路径；成功后展开目标父级；失败 toast，树保持原样。
   - 原有「拖到分组标题」行为保持不变（同一个 NOTE_DRAG_MIME）。
   - 不要求同级排序（不做上下插入线）。
D. **展开记忆 + 自动展开**：`collapsedIds` 持久化到 localStorage（键如 `organize-sidebar-note-tree-collapsed`，JSON 数组，异常静默）；当前打开的笔记的所有祖先自动展开，并 `scrollIntoView({ block: "nearest" })` 一次。
E. **键盘与可访问性**：行链接与按钮有 `focus-visible:ring-2 ring-ring`；在行上按 `Shift+F10` 或 ContextMenu 键能打开菜单（若复用组件已支持则不额外做）；图标按钮有中文 aria-label（「新建子页面」「更多操作」）。

## 改哪些文件（预计）
- `apps/web/components/layout/sidebar.tsx`（SidebarNoteTree 及其父组件传参）；若太大可抽 `components/layout/sidebar-note-tree.tsx`（保持导出与现有测试选择器不变）。
- 可能新增 `apps/web/lib/notes/tree-drop.ts`（合法目标判断纯函数）+ 单测。
- 新组件测试 `components/layout/sidebar-note-tree.test.tsx`（jsdom + createRoot + act，参照仓库现有组件测试写法）。

## 约束
- 只用现有设计 token 与共享组件（Button、dropdown-menu、context-menu、ListItemContextMenu、toast、prompt-dialog），不引入新 UI 库/依赖。
- 不改笔记 document JSON / blockId / revision / 保存队列 / 角色 RPC / ydoc 保存顺序；不改数据库 schema。
- 不在侧栏祖先加 transform/contain。
- 保持现有 e2e 选择器与 `data-sidebar-group` 等属性；改到的测试同步更新。
- 分组 drop、查看更多/收起、`limitNoteRoots` 逻辑保持。

## 验收标准
1. 悬停任一笔记行出现「+」「⋯」；点「+」创建子页面并跳转，父级展开。
2. 右键或「⋯」出现菜单，重命名/移动/复制链接/删除都能用，删除有确认、危险样式。
3. 把 A 拖到 B 上，A 变成 B 的子页面；拖到自身/后代无效。
4. 折叠某父级后刷新仍折叠；打开一个深层子笔记时祖先自动展开并可见高亮。
5. 键盘 Tab 能看到焦点环；图标按钮有 aria-label。
6. 新增单测/组件测试覆盖：合法 drop 判断、展开持久化读写、自动展开祖先、菜单项渲染与禁用、「+」调用 createNewNote 带 parent_note_id。
7. `tsc --noEmit`、`lint`、`vitest run` 全过；PR CI 五项全绿后 squash 合并。

## 完成定义
PR 已 squash 合并、master 已同步、PROGRESS.md 记录完整（只留本地），最后输出总结（先写用户能感受到的变化）。
