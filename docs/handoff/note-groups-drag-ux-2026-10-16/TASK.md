# 任务：收紧笔记列表拖入分组的反馈与可发现性（规划：五狗；执行：ZCode）

仓库 /Users/k/Documents/ZCode/Organize，基线 master `818bd7f`（#356 已合并）。只做下面这一件事，不要扩大范围。

## 背景
`migration-plan.md`「笔记列表与树」行（拖动分组）；`docs/handoff/codex-resume-2026-10-16/HANDOFF.md` 列表遗留「拖动分组 / 自动归组 / 标签条」。当前已有链路：
- MIME：`NOTE_DRAG_MIME = "application/x-organize-note"`（`note-groups-bar.tsx`）
- 源：`note-card.tsx` 在提供 `onMoveToGroup` 时 `draggable` + `setData` + `effectAllowed=move`
- 目标：`NoteGroupsBar` 各 chip（除「全部」）与侧栏 `SidebarGroupedNotes` 的 `onDragOver`/`onDrop` → `onDropNote` / `moveNotesToGroup`
- 成功 toast：`page.tsx` 的 `handleMoveNoteToGroup` → `runGroupOp(..., "已移到「…」")`

缺口（实盘读代码可见，本轮只收这些）：拖源几乎无视觉态（无 opacity / cursor-grab / dragging 标记）；拖拽进行中分组条也不预亮可投放 chip，用户靠「碰巧拖到 chip 才出现 ring」才知道能拖；分组条旁无一句可发现性提示。不改 membership API / DB schema；不做自动归组算法；不做跨 tab 并发新建（需 DB 唯一约束，另开任务）。

## 目标
在**不改** `moveNotesToGroup` 签名、不改表结构/RLS、不重做自动归组的前提下，让「把笔记卡片拖到分组条归类」更可发现、拖拽中反馈更清晰。侧栏已有 drop 高亮可对齐小改，但不要重构侧栏树。

## 执行步骤（按顺序，一步做完再做下一步）
1. `git checkout master && git pull origin master`，确认 HEAD 为 `818bd7f` 或更新；`git checkout -b fix/note-groups-drag-ux`。
2. 读并核对真实路径，把「当前拖组 UX 缺什么」写进 `docs/handoff/note-groups-drag-ux-2026-10-16/PROGRESS.md`：
   - `apps/web/components/notes/note-groups-bar.tsx`（chip drop / `dropKey` / `NOTE_DRAG_MIME`）
   - `apps/web/components/notes/note-card.tsx`（`dragProps`）
   - `apps/web/app/(main)/notes/page.tsx`（`NoteGroupsBar` 接线、`handleMoveNoteToGroup`）
   - 可选对照：`apps/web/components/layout/sidebar.tsx` 侧栏 drop（勿大改）
3. 最小 UX 收紧（优先可测纯辅助，再接线；改动保持小）：
   a) **拖源反馈**（`note-card.tsx`）：拖开始时给卡片加短暂 dragging 态（例如 `opacity-60` + `data-dragging` / `cursor-grab`→`cursor-grabbing`）；`onDragEnd` 清掉。不要改卡片菜单/收藏/置顶逻辑。
   b) **投放目标预亮**（`note-groups-bar.tsx`）：在文档级或组件内感知「正在拖 `NOTE_DRAG_MIME` 的笔记」（`dragstart`/`dragend` 或由父组件下发 `draggingNote`/`isDraggingNote` prop）时，给所有**可投放** chip（分组 +「未分组」，不含「全部」）加一档轻量可投放样式（虚线边/muted ring 即可）；现有 hover `dropKey` 的 `ring-2 ring-primary` 保留为「当前对准」态，两者层次要分清。
   c) **可发现性**（分组条附近一句即可）：当 `groups.length > 0` 时，在 `NoteGroupsBar` 旁或下方显示一行 muted 小字提示（中文，如「拖动笔记到分组上可归类」）；无分组时不显示。不要做成模态、不要挡操作。
   d) **勿做**：不改 `moveNotesToGroup` / membership API / DB；不改 `onAutoGroup` 算法与 `auto-group-dialog`；不改跨 tab 并发新建；不改 #356 的 `loadError` 错误条；不重做侧栏树（侧栏若只对齐「拖拽中预亮」可顺手，但非必须）。
4. 单测：若抽了纯函数（例如「哪些 chip key 可投放」「是否显示拖组提示」），写 vitest 放在 `apps/web/lib/notes/` 或紧邻组件的 `*.test.ts(x)`；否则至少保证现有 `groups.test.ts` 与相关测试全绿。不要为大 mock 整页而测。
5. 本地验证并记录退出码：`corepack pnpm -C apps/web exec tsc --noEmit`、`corepack pnpm -C apps/web lint`、`corepack pnpm -C apps/web exec vitest run`。全部通过才继续。
6. 提交（如 `fix(notes): clarify note drag-to-group affordances`），只 add 本次代码/测试文件（`docs/handoff/*` 保持未跟踪）；push 分支，`gh pr create`，正文写清问题、改法、测试。等 CI 全绿后 `gh pr merge --squash --delete-branch`，再 `git checkout master && git pull` 同步。CI 失败就看真实日志修；Docker Hub 限流等与改动无关的基础设施失败可重跑该 job；修不了就停下写交接。

## 禁止
不 force push、不直推 master、不改 3000/3200 端口上的服务、不动 .env、不写密钥、不改 DB schema/RLS、不做自动归组算法、不做跨 tab 并发新建、不改历史/评论/冲突模块、不做待办/画布。

## 额度与交接（必须遵守）
官方没有「额度降到 3%」的事件钩子，你要自己保证：
- 每完成上面一个步骤，就把进度追加写到 `docs/handoff/note-groups-drag-ux-2026-10-16/PROGRESS.md`（做了什么、当前分支/提交、下一步）。这样随时断掉下一个 Agent 都能接。
- 若你能查到自己的额度，剩余 ≤5% 时开始准备交接，≤3% 时立即停新工作。
- 一旦遇到额度/限流/配额类报错，立刻停止编码，写 `docs/handoff/note-groups-drag-ux-2026-10-16/HANDOFF.md`（目标、分支、HEAD、已完成、未完成、验证结果、下一步）和可直接粘贴的 `PROMPT.md`，然后退出。

## 结束汇报（中文）
做了什么、分支/提交/PR 链接、各验证命令结果、是否合并、剩余事项。
