# 任务：笔记树加载失败时，面包屑与「移动到」对话框也诚实提示（规划：五狗；执行：ZCode）

仓库 /Users/k/Documents/ZCode/Organize，基线 master `d6f9e7d`（#364 已合并）。只做下面这一件事，不要扩大范围。

## 背景
`migration-plan.md`「笔记编辑/状态」行。#364 已让笔记详情页 `app/(main)/notes/[id]/page.tsx` 的 `loadNoteTree` 失败时保留上次快照，并新增 `noteTreeLoadError` state（约 168 行）、子页面区显示「子页面加载失败」+「重试」（参考 `apps/web/lib/notes/note-tree-load.ts`、`components/notes/note-child-pages.tsx` 的写法）。#364 的 PROGRESS.md 登记了可选后续：**面包屑 `NoteHierarchyBar` 和 `NoteMoveDialog` 失败时没有独立错误提示**。本轮就收口这一项。

现状（请先核对）：
- `components/notes/note-hierarchy-bar.tsx`：只接 `notes`，没有 loadError。笔记树从未加载成功（`allNotes=[]`）而当前笔记其实有父页面（`parentNoteId` 非空）时，`getNoteAncestors` 为空，面包屑显示成「笔记 › 当前笔记」，**看起来像顶层笔记**；「更改父页面」弹层的候选列表为空或是旧快照，没有任何提示。
- `components/notes/note-move-dialog.tsx`：同样只接 `notes`。树加载失败时候选列表为空/旧快照，用户以为「没有别的页面可选」，没有提示也没有重试。
- page.tsx 的挂载点：`NoteHierarchyBar` 约 1532 行，`NoteMoveDialog` 约 1810 行，都只传 `notes={allNotes}`。

## 目标
两个组件都新增可选 props `loadError?: string | null`、`onRetry?: () => void`，page.tsx 两个挂载点传 `loadError={noteTreeLoadError}`、`onRetry={() => void loadNoteTree()}`。不传这两个 props 时渲染与现在完全一致。成功路径行为完全不变。

## 执行步骤（按顺序，一步做完再做下一步）
1. `git checkout master && git pull origin master`，确认 HEAD 为 `d6f9e7d` 或更新；`git checkout -b fix/note-tree-nav-load-honesty`。
2. 读并核对上面 3 点，逐条把「是否属实」写进 `docs/handoff/note-tree-nav-load-honesty-2026-10-17/PROGRESS.md`。
3. 最小诚实修复：
   a) `NoteHierarchyBar`：
      - 新增可选 props `loadError`、`onRetry`。
      - 当 `loadError` 为真、`parentNoteId` 非空、且 `ancestors.length === 0` 时，在「笔记」根和当前笔记之间插入一个灰色占位段（如文字「上级页面」，`title`/`aria-label` 写「上级页面加载失败」），不要让它看起来像顶层笔记。其它情况面包屑不变。
      - 「更改父页面」弹层内：`loadError` 为真时，在搜索框下方显示 `role="alert"` 简短红色提示（文案用 `loadError`，并加「，候选列表可能不完整」）+「重试」按钮（仅传了 `onRetry` 时渲染，点击调 `onRetry`）。「顶层笔记」选项和已有候选照常显示。
   b) `NoteMoveDialog`：
      - 新增可选 props `loadError`、`onRetry`。
      - `loadError` 为真时，在候选列表上方显示 `role="alert"` 简短红色提示（`loadError` +「，候选列表可能不完整」）+「重试」按钮（仅传了 `onRetry` 时渲染）。「顶层笔记」选项、已有候选、确认/取消逻辑、`handleConfirm` 的错误展示全部不变。
   c) `page.tsx`：两个挂载点各加 `loadError={noteTreeLoadError}`、`onRetry={() => void loadNoteTree()}`。其它不改。
   d) 样式：可复用 #364 新增的 `.note-child-pages-error` 的视觉思路，在 `app/globals.css` 追加最小样式（如 `.note-tree-load-error`），不改已有规则。
   e) **勿做**：不改 `loadNoteTree`、`note-tree-load.ts`、`empty-note.ts`、丢弃逻辑；不改 `lib/notes/tree.ts` 的 `getNoteAncestors`/`getParentCandidates`/`buildNoteTree`；不改 `handleMove`、`updatePageMetadata`、编辑器、子页面区、Backlinks、LinkedTaskBanner、分组/标签/历史/评论；不改保存会话、协作；不做待办、画布、跨 tab 并发新建。
4. 单测（jsdom + createRoot/act，写法参考 `components/notes/note-child-pages.test.tsx`；需要时 vi.mock `next/navigation`、`next/link`）：
   - 新建 `components/notes/note-hierarchy-bar.test.tsx`：无 loadError 时渲染与旧行为一致（有父链显示父链；无父链无占位）；loadError + parentNoteId 非空 + 无祖先时出现「上级页面」占位；loadError 但祖先存在时不出现占位。弹层内容如在 jsdom 下难以打开，可只测面包屑部分并在 PROGRESS.md 写明。
   - 新建 `components/notes/note-move-dialog.test.tsx`（Radix Dialog 在 jsdom 下若渲染困难，可只测组件在 `open` 时是否出现 `role="alert"` 和「重试」，点击重试调 `onRetry`；无 loadError 时不出现 alert）。若确实无法在 jsdom 稳定渲染 Dialog，把提示条抽成同文件内导出的小组件单测，并在 PROGRESS.md 写明原因。
   - `page.test.tsx` 里对这两个组件的 mock 不要改坏。
5. 本地验证并记录退出码：`corepack pnpm -C apps/web exec tsc --noEmit`、`corepack pnpm -C apps/web lint`、`corepack pnpm -C apps/web exec vitest run`。全部通过才继续。
6. 提交（如 `fix(notes): surface note tree load failures in breadcrumb and move dialog`），只 add 本次代码/测试/样式文件（`docs/handoff/*` 保持未跟踪）；push 分支，`gh pr create`，正文写清问题、改法、测试。等 CI 全绿后 `gh pr merge --squash --delete-branch`，再 `git checkout master && git pull` 同步。CI 失败就看真实日志修；Docker Hub 限流或已知时序 flake（如 `e2e/dashboard-workflows.spec.ts:62` 768px 断点）等与改动无关的失败可只重跑该 job 一次，并在 PROGRESS.md 写明判定依据；修不了就停下写交接。

## 禁止
不 force push、不直推 master、不改 3000/3200 端口上的服务、不动 .env、不写密钥、不改 DB schema/RLS、不改任何 RPC SQL、不做待办/画布、不做跨 tab 并发新建。

## 额度与交接（必须遵守）
官方没有「额度降到 3%」的事件钩子，你要自己保证：
- 每完成上面一个步骤，就把进度追加写到 `docs/handoff/note-tree-nav-load-honesty-2026-10-17/PROGRESS.md`（做了什么、当前分支/提交、下一步）。这样随时断掉下一个 Agent 都能接。
- 若你能查到自己的额度，剩余 ≤5% 时开始准备交接，≤3% 时立即停新工作。
- 一旦遇到额度/限流/配额类报错，立刻停止编码，写 `docs/handoff/note-tree-nav-load-honesty-2026-10-17/HANDOFF.md`（目标、分支、HEAD、已完成、未完成、验证结果、下一步）和可直接粘贴的 `PROMPT.md`，然后退出。

## 结束汇报（中文）
做了什么、分支/提交/PR 链接、各验证命令结果、是否合并、剩余事项。
