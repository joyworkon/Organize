# 任务：笔记页「笔记树」加载失败不清空、不误删有子页面的空笔记（规划：五狗；执行：ZCode）

仓库 /Users/k/Documents/ZCode/Organize，基线 master `d6d5971`（#363 已合并）。只做下面这一件事，不要扩大范围。

## 背景
`migration-plan.md`「笔记编辑/状态」行。前几轮已把分组/标签/历史/反链/关联阅读/关联任务横幅的「加载失败不撒谎」收口（#355–#363，可参考 `apps/web/lib/notes/linked-task-banner-load.ts`、`backlinks-load.ts` 的写法）。本轮收口笔记详情页 `app/(main)/notes/[id]/page.tsx` 里的 `loadNoteTree`（约 324 行）。

现状（请先核对）：
- `loadNoteTree` 只取 `data`，忽略 `error`：查询失败时 `setAllNotes([])`，**把整棵笔记树清空**。它在笔记加载完成后（约 538 行）和每次 `organize:notes-changed` 事件（约 554 行）都会被调用，所以任何一次失败都会清掉上次成功的树。
- `allNotes` 被 `NoteHierarchyBar`（面包屑）、编辑器 `noteTree`、`NoteChildPages`（子页面列表）、`NoteMoveDialog` 共用：失败后子页面区会显示成「没有子页面 / 新建子页面」，面包屑丢父级。
- **数据安全风险**：离开页面时的空笔记丢弃逻辑（约 650 行 `shouldDiscardEmptyNote`）用 `allNotesRef.current.some(n => n.parent_note_id === noteId)` 判断 `hasChildren`。笔记树加载失败（或还没加载成功）时它恒为 false，一篇「空标题空正文但有子页面」的新笔记可能被当成空笔记**永久删除**。`lib/notes/empty-note.ts` 的注释写明「任何一项不确定都保留」，现在违反了这条。

## 目标
笔记树加载失败时：保留上次成功的 `allNotes`，不清空；子页面区显示一条简短中文错误提示（如「子页面加载失败」）+「重试」按钮；笔记树从未成功加载或最近一次加载失败时，丢弃判断把 `hasChildren` 视为「不确定 → 保留」（即不丢弃）。成功路径行为完全不变。不改 DB schema/RLS、不改任何 RPC/SQL、不改 `shouldDiscardEmptyNote` 本身的规则、不改保存会话/协作/编辑器。

## 执行步骤（按顺序，一步做完再做下一步）
1. `git checkout master && git pull origin master`，确认 HEAD 为 `d6d5971` 或更新；`git checkout -b fix/note-tree-load-honesty`。
2. 读并核对 `page.tsx` 的 `loadNoteTree`、两处调用点、`allNotesRef` 与丢弃逻辑，以及 `components/notes/note-child-pages.tsx`，把上面 3 点「是否属实」逐条写进 `docs/handoff/note-tree-load-honesty-2026-10-17/PROGRESS.md`。
3. 最小诚实修复（先纯函数，再接线；改动保持小）：
   a) 新建纯函数文件 `apps/web/lib/notes/note-tree-load.ts`，例如：
      - `nextNoteTreeAfterLoad({ previous, data, error })` → `{ notes, loadError, reliable }`：成功 → 用 `data` 映射成现有的 `NoteTreeItem` 形状（字段映射与现在完全一致），`loadError=null`，`reliable=true`；失败 → 保留 `previous`，`loadError=NOTE_TREE_LOAD_ERROR_MESSAGE`，`reliable=false`。
      - `hasChildrenForDiscard({ notes, noteId, reliable })` → `reliable` 为假时返回 true（不确定就当有子页面、保留笔记）；否则返回 `notes.some(n => n.parent_note_id === noteId)`。
      - 文案常量 `NOTE_TREE_LOAD_ERROR_MESSAGE = "子页面加载失败"`。
   b) 改 `page.tsx`：`loadNoteTree` 读取 `error`，用 (a) 计算；新增 `noteTreeLoadError` state 和一个 `noteTreeReliableRef`（初始 false，只有成功加载后才为 true；previous 用现有 `allNotesRef` 读取，避免 effect 闭包旧值——#362 踩过这个坑）。`noteId` 变化时把 `noteTreeReliableRef` 重置为 false。丢弃逻辑的 `hasChildren` 改用 `hasChildrenForDiscard({ notes: allNotesRef.current, noteId, reliable: noteTreeReliableRef.current })`。其它用到 `allNotes` 的地方不改。
   c) 改 `NoteChildPages`：新增可选 props `loadError?: string | null`、`onRetry?: () => void`。有 `loadError` 时在子页面区显示 `role="alert"` 的简短红色提示 +「重试」按钮（点击调 `onRetry`）；有旧子页面列表时照常显示列表、提示后加「，显示的是上次加载结果」。不传这两个 props 时渲染与现在完全一致。page.tsx 挂载点传 `loadError={noteTreeLoadError}`、`onRetry={() => void loadNoteTree()}`。
   d) **勿做**：不改 `shouldDiscardEmptyNote` / `empty-note.ts`；不改 `NoteHierarchyBar`、`NoteMoveDialog`、编辑器、Backlinks、LinkedTaskBanner、分组/标签/历史/评论；不改保存会话、协作、mutateTrash 调用；不做待办、画布、跨 tab 并发新建。
4. 单测：`apps/web/lib/notes/note-tree-load.test.ts`，至少覆盖：成功替换且字段映射正确（title/icon 空值转 null）；data 为 null 且无 error 时得到空数组且 reliable=true；失败保留 previous、设置 loadError、reliable=false；失败后再成功恢复；`hasChildrenForDiscard` 在 reliable=false 时为 true、reliable=true 有子页面为 true、reliable=true 无子页面为 false。若 `note-child-pages` 已有测试则补一个 loadError 渲染用例，没有就不强求。`page.test.tsx` 里对 `NoteChildPages` 的 mock 不要改坏。
5. 本地验证并记录退出码：`corepack pnpm -C apps/web exec tsc --noEmit`、`corepack pnpm -C apps/web lint`、`corepack pnpm -C apps/web exec vitest run`。全部通过才继续。
6. 提交（如 `fix(notes): keep note tree and empty-note discard honest when the tree fails to load`），只 add 本次代码/测试文件（`docs/handoff/*` 保持未跟踪）；push 分支，`gh pr create`，正文写清问题（特别是误删风险）、改法、测试。等 CI 全绿后 `gh pr merge --squash --delete-branch`，再 `git checkout master && git pull` 同步。CI 失败就看真实日志修；Docker Hub 限流或已知时序 flake（如 `e2e/dashboard-workflows.spec.ts:62` 768px 断点）等与改动无关的失败可只重跑该 job 一次，并在 PROGRESS.md 写明判定依据；修不了就停下写交接。

## 禁止
不 force push、不直推 master、不改 3000/3200 端口上的服务、不动 .env、不写密钥、不改 DB schema/RLS、不改任何 RPC SQL、不做待办/画布、不做跨 tab 并发新建。

## 额度与交接（必须遵守）
官方没有「额度降到 3%」的事件钩子，你要自己保证：
- 每完成上面一个步骤，就把进度追加写到 `docs/handoff/note-tree-load-honesty-2026-10-17/PROGRESS.md`（做了什么、当前分支/提交、下一步）。这样随时断掉下一个 Agent 都能接。
- 若你能查到自己的额度，剩余 ≤5% 时开始准备交接，≤3% 时立即停新工作。
- 一旦遇到额度/限流/配额类报错，立刻停止编码，写 `docs/handoff/note-tree-load-honesty-2026-10-17/HANDOFF.md`（目标、分支、HEAD、已完成、未完成、验证结果、下一步）和可直接粘贴的 `PROMPT.md`，然后退出。

## 结束汇报（中文）
做了什么、分支/提交/PR 链接、各验证命令结果、是否合并、剩余事项。
