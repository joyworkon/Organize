# PROGRESS — notes-sidebar-tree-actions（2026-10-19）

基线：master `d6dc3ab`（含 #468）。分支：`feat/notes-sidebar-tree-actions`。

## 日志
- [x] master 已同步（Already up to date，HEAD=d6dc3ab），分支已建。
- [x] 勘察 sidebar.tsx / note-card.tsx / note-move-dialog.tsx / notes page / create-note.ts / tree.ts
- [x] 纯函数 tree-drop + 展开持久化 + 单测（tree-drop.test.ts 12 例、tree-expansion.test.ts 9 例、delete-note.test.ts 6 例）
- [x] 行内「+」「⋯」+ 右键菜单（components/layout/sidebar-note-tree.tsx，ContextMenu 复用；「⋯」/Shift+F10 经合成 contextmenu 事件）
- [x] 拖放嵌套 + 高亮 + 失败回滚（document dragstart 记 draggedId；canDropNoteOn 防自身/后代；persistNoteMove 同移动对话框路径）
- [x] 展开记忆 + 自动展开祖先 + scrollIntoView（共享 localStorage 键 + 事件跨实例同步）
- [x] 焦点环与 aria-label（focus-visible:ring-2 ring-ring；「新建子页面」「更多操作」；Shift+F10/ContextMenu 键）
- [x] 组件测试（sidebar-note-tree.test.tsx 13 例全过）
- [x] tsc ✅ / lint ✅ / vitest ✅（333 文件 2689 例全过，2026-10-19 21:54）
- [x] commit（bb8c74c）→ push → PR **#469** → CI 五项全绿（verify 3m50s / db-test 3m34s / e2e-test 7m16s / sw-e2e 4m27s / collab-e2e 11m13s）→ squash merge → master 已同步（`37429f7`），本地+远程特性分支已删

## 遗留 / 说明
- 触屏方案：行内按钮 `max-md:opacity-100` 常显（已在 PR 写明）。
- 权限：侧栏树只查本人笔记，菜单默认全可写；组件留 `isNoteWritable` 开关，false 时只给 打开/复制链接（组件测试覆盖）。
- 「⋯」与 Shift+F10/ContextMenu 键通过在行元素上派发合成 contextmenu 事件复用自研 ContextMenu，未新造菜单组件。
- 重命名/移动写库均同步递增 content_revision（与 PATCH /api/notes/[id]、persistNoteMove 同款），防止已打开编辑器持旧 revision 自动保存静默还原。
- 删除当前打开的笔记会跳回 /notes；离线删除入队路径行即刻本地隐藏。

## 勘察结论
- `sidebar.tsx`：`Sidebar`（L95–832）持有 `supabase`/`loadNoteTree`（L198–224，rows 存 `lastNoteRowsRef`，树存 `noteTree`）；`SidebarGroupedNotes`（L840–952）用 `useNoteGroups()`，分组标题 drop 走 `moveNotesToGroup`；`SidebarNoteTree`（L954–1079）每行 chevron+Link，`collapsedIds` 仅内存，Link 上 `onDragStart` 写 `NOTE_DRAG_MIME`。
- `note-card.tsx`：右键用 `ListItemContextMenu`（note 方言：在新标签页打开/复制链接/置顶/删除），「⋯」是 Radix `DropdownMenu`（含 移动到→`NoteMoveDialog`、删除→页面 `onDelete`）。
- `components/ui/context-menu.tsx`：自研 ContextMenu（仅右键触发，无键盘支持）；`ContextMenuTrigger asChild` 合并 onContextMenu——「⋯」与 Shift+F10 可通过在 Row 元素上 dispatch 合成 `contextmenu` 事件复用同一菜单。
- 移动保存路径：notes 页 `handleConfirmMove`（page.tsx L776–809）→ `persistNoteMove`（page-utils.ts L112–125，读 content_revision +1 后 update parent_note_id，成功后 onPersisted 广播 notes-changed）。把 `persistNoteMove`/`NoteMoveClient` 挪到 `lib/notes/tree-drop.ts`，page-utils 改 re-export，页面 0 改动。
- 重命名：仓库无现成「只改标题」客户端 helper（详情页走保存会话管线，不便侧栏复用）；按 PATCH /api/notes/[id] 与 persistNoteMove 同款「读 revision→update+revision 递增」模式新增 `persistNoteRename`（直写 client，mock 可用）。
- 删除：`mutateTrash("note",[id],"soft_delete")`（lib/trash/client.ts，成功自动广播 notes-changed）+ 离线入队（enqueueNoteDelete/findNoteCreate/removeNoteCreate）。抽 `lib/notes/delete-note.ts` 的 `moveNoteToTrash`，page.tsx 的 deleteNote 重构复用，侧栏同用。确认弹窗与 note-card 路径一致用原生 confirm。
- 权限：侧栏树查询 `.eq("user_id", user.id)` 只含本人笔记，天然全权限；组件留 `isNoteWritable` 可选 prop（默认全可写），false 时菜单只给 打开/复制链接（对应 TASK「查不到权限就只给打开/复制链接」），组件测试覆盖禁用分支。
- 全部笔记扁平行：Sidebar 增加 `noteRows` state（与 noteTree 同点 set），透传 SidebarGroupedNotes→SidebarNoteTree 喂 NoteMoveDialog。
- 展开持久化：共享键 `organize-sidebar-note-tree-collapsed`（JSON 数组），多树实例读-合并-写 + `organize:sidebar-note-tree-collapsed-changed` 事件互同步；自动展开祖先用 `findTreeAncestorIds`+`expandTreeIds`；scrollIntoView 每 activeId 一次（ref 去重），row 上加 `data-sidebar-note-id`。
- 拖放：dragover 期拿不到 getData → document 级 dragstart 监听（dragstart 时可读 getData）记录 draggedNoteId，drop/dragend 清除；`canDropNoteOn`（lib/notes/tree-drop.ts）= 非自身且非后代（getDescendantIds）；子孙必与被拖节点同分组段，单段内判断完备。高亮 `bg-primary/10 ring-1 ring-primary`（与分组一致）。
- 触屏方案：行内按钮 `max-md:opacity-100` 常显（PR 写明）；焦点环 focus-visible:ring-2 ring-ring（mobile.css 已有 sidebar a/button outline，叠加 tailwind ring 按 TASK E）。
- 组件测试先例：`@vitest-environment jsdom` + createRoot + act + vi.mock("next/navigation")；jsdom 无 DragEvent/scrollIntoView，用挂 dataTransfer 的普通 Event、Element.prototype.scrollIntoView stub。
