# 笔记列表拖入分组：反馈与可发现性收紧（进度）

分支 `fix/note-groups-drag-ux`，基于 master `818bd7f`（#356 已合并）。任务全文见同目录 TASK.md。

## 步骤 1：同步 + 建分支 ✅

- `git checkout master && git pull origin master` → Already up to date，HEAD `818bd7f`。
- 已建并切换到 `fix/note-groups-drag-ux`。

## 步骤 2：读代码核对现状 ✅（2026-10-16）

当前拖组链路缺口（实读以下文件）：

- `apps/web/components/notes/note-groups-bar.tsx`
  - `NOTE_DRAG_MIME = "application/x-organize-note"`（L16）。
  - chip() 内 `droppable = key !== "all"`；`onDragOver` 校验 `types.includes(NOTE_DRAG_MIME)` 后 `setDropKey(key)`，样式 `ring-2 ring-primary ring-offset-1`（L55）——即「对准」高亮**只在拖到 chip 上才出现**，拖拽进行中无预亮；组件对「正在拖笔记」无任何感知。
  - 「未分组」chip 仅 `groups.length > 0` 时渲染（L117）。
- `apps/web/components/notes/note-card.tsx`
  - `dragProps`（L101–109）：提供 `onMoveToGroup` 时 `draggable + setData + effectAllowed=move`。**无 dragging 视觉态**（无 opacity / data 标记 / grab 光标），无 `onDragEnd`；卡片基类固定 `cursor-pointer`。
- `apps/web/app/(main)/notes/page.tsx`
  - L967–977 `NoteGroupsBar` 接线；L675–679 `handleMoveNoteToGroup` → `runGroupOp` 成功 toast「已移到「…」」。本轮无需改此文件。
- 对照 `apps/web/components/layout/sidebar.tsx`
  - `SidebarGroupedNotes` 分组头 drop（L818–835）：同样只有 hover `dropKey` 高亮（`bg-primary/10 ring-1 ring-primary`），无预亮。侧栏树不重构、本轮不改（任务标注非必须）。
- 辅助事实：`cn` = `twMerge(clsx(...))`（`lib/utils.ts`），后写的 border-color 类可覆盖先写的；vitest 全局 node 环境，组件测试用 `// @vitest-environment jsdom` + createRoot/act 模式（见 `note-save-status.test.tsx`）。

### 改法（保持最小，仅动 2 个组件 + 新增测试）

1. **note-card.tsx 拖源反馈**：`isDraggingNote` state；`dragProps` 补 `data-dragging` + `onDragEnd` 清理；基类光标在可拖时改 `cursor-grab active:cursor-grabbing`（否则保持 `cursor-pointer`），dragging 时 `opacity-60`。
2. **note-groups-bar.tsx 投放预亮**：组件内 `useEffect` 在 document 上监听 `dragstart`/`dragend`，`dataTransfer.types` 含 `NOTE_DRAG_MIME` 时置 `noteDragging`；此时所有可投放 chip（分组 + 未分组，不含全部）加 `border-dashed border-primary/60`，现有 `dropKey` 的 `ring-2 ring-primary` 保留为「当前对准」态（层次：虚线=可放，实环=对准）。文档级监听天然覆盖侧栏笔记树发起的同 MIME 拖拽。
3. **可发现性提示**：`NoteGroupsBar` 根节点改 `flex-col`，`groups.length > 0` 时在 chip 行下方渲染一行 `text-xs text-muted-foreground` 提示「拖动笔记到分组上可归类」；无分组不显示。
4. **测试**：新增 `note-groups-bar.test.tsx`（jsdom，同 note-save-status 模式）：提示行有无分组时的显隐；document dragstart/dragend（伪造 dataTransfer）驱动可投放 chip 预亮类的出现/消失、「全部」chip 不预亮。不为整页 NoteCard 建 mock（其 useRouter 依赖重，不在本轮测）。

明确不做：`moveNotesToGroup`/membership API/DB、自动归组、跨 tab 并发新建、#356 的 loadError 错误条、侧栏树重构。

## 步骤 3–5：实现 + 测试 + 本地验证 ✅（2026-10-16）

改动文件（共 3 个，未动 page.tsx / sidebar.tsx / API / DB）：

- `apps/web/components/notes/note-groups-bar.tsx`
  - 新增 `useNoteDragActive()`：document 级 `dragstart`/`dragend` 监听，`dataTransfer.types` 含 `NOTE_DRAG_MIME` 时置真（覆盖笔记卡片与侧栏笔记树两种拖源），dragend 无条件清。
  - chip：`noteDragging && droppable && "border-dashed border-primary/60"` 预亮；`dropKey` 的 `ring-2 ring-primary ring-offset-1` 保留为对准态。
  - 根节点改 `flex-col`，`groups.length > 0` 时 chip 行下方渲染 `text-xs text-muted-foreground` 提示「拖动笔记到分组上可归类」。
- `apps/web/components/notes/note-card.tsx`
  - `isDraggingNote` state；`dragProps` 补 `data-dragging`、`onDragStart` 置位、`onDragEnd` 清位。
  - `cardBaseClass`：可拖时（提供 `onMoveToGroup`）`cursor-grab active:cursor-grabbing`，否则维持 `cursor-pointer`；dragging 时 `opacity-60`。
- 新增 `apps/web/components/notes/note-groups-bar.test.tsx`（jsdom + createRoot/act，3 例）：提示行显隐；dragstart 后分组/未分组 chip 出现 `border-dashed`、全部不出现、dragend 复原；非笔记 MIME 不预亮。

本地验证退出码（2026-10-16）：

- `corepack pnpm -C apps/web exec tsc --noEmit` → **0**
- `corepack pnpm -C apps/web lint` → **0**（No ESLint warnings or errors）
- `corepack pnpm -C apps/web exec vitest run` → **0**（Test Files 234 passed | 1 skipped；Tests 1770 passed | 2 skipped；输出中的 `Not implemented: window.focus` 为 notifications-click 测试既有噪音，非失败）
- 单跑新测试 `vitest run components/notes/note-groups-bar.test.tsx` → 3 passed。

## 步骤 6：提交 / PR / 合并 ✅（2026-10-16）

- 提交 `b2bd2fc` `fix(notes): clarify note drag-to-group affordances`（只含 3 个代码/测试文件，docs/handoff 保持未跟踪）。
- 分支已 push，PR **#357**：https://github.com/joyworkon/Organize/pull/357
- CI 五项全绿：verify 2m18s / db-test 1m38s / sw-e2e 4m25s / e2e-test 8m31s / collab-e2e 11m13s。
- `gh pr merge 357 --squash --delete-branch` → master **`6242f11`**（#357），本地与远程特性分支均已删除（remote-tracking 残留引用已 `git remote prune` 清掉），master 已同步。

## 任务完成

无遗留；范围内明确不做的事项（自动归组算法、跨 tab 并发新建、侧栏树重构、DB/API 改动）未触碰。
