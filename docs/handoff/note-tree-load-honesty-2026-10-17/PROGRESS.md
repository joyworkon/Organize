# PROGRESS — 笔记树加载失败不清空 / 不误删有子页面的空笔记

任务原文见同目录 TASK.md。执行者：ZCode。

## 步骤 1 ✅ 同步与建分支
- `git checkout master && git pull origin master` → 已是最新，HEAD = `d6d5971`（#363）。
- `git checkout -b fix/note-tree-load-honesty` 完成。
- 工作区仅有 `docs/handoff/*` 未跟踪目录，无其它脏改动。

## 步骤 2 ✅ 核对现状（三点全部属实）

文件：`apps/web/app/(main)/notes/[id]/page.tsx`（基线 d6d5971 行号）

### 第 1 点：`loadNoteTree` 忽略 `error`，失败即清空整棵树 — **属实**
- L324–344：`const { data } = await supabase.from("notes").select("id, title, icon, parent_note_id, updated_at")...`，只解构 `data`，`error` 被丢弃。
- 失败时 supabase-js 返回 `data = null`，随后 `setAllNotes((data || []).map(...))` → `setAllNotes([])`，上次成功的树被清空。
- 调用点两处：
  - L538：`loadNote()` 成功路径末尾 `void loadNoteTree()`（笔记加载完成后）。
  - L554–555：`window.addEventListener("organize:notes-changed", reload)`，每次事件都重载。
- 因此任意一次失败（瞬时网络 / 5xx / RLS 拒绝）都会抹掉上次成功结果，直到下一次成功。

### 第 2 点：`allNotes` 被四处共用，失败后子页面区与面包屑撒谎 — **属实**
- L165 `const [allNotes, setAllNotes] = useState<NoteTreeItem[]>([])`。
- 消费方：L1529 `NoteHierarchyBar notes={allNotes}`（面包屑）、L1745 `TipTapEditor noteTree={allNotes}`、L1758 `NoteChildPages notes={allNotes}`、L1803 `NoteMoveDialog notes={allNotes}`。
- `components/notes/note-child-pages.tsx` L20 `children = notes.filter(parent_note_id === noteId)`；L55 `children.length === 0` 时只渲染「新建子页面」按钮——加载失败后会伪装成「没有子页面」。面包屑同理丢父级。

### 第 3 点：空笔记丢弃用不可靠的 `allNotesRef` 判 `hasChildren`，有误删风险 — **属实**
- L272 `allNotesRef = useRef<NoteTreeItem[]>([])`，L631–633 由 `allNotes` 同步。
- L639–671 `useEffect(..., [noteId])` 的 cleanup（离开/切换笔记时）调 `shouldDiscardEmptyNote({ ..., hasChildren: allNotesRef.current.some((n) => n.parent_note_id === noteId), ... })`，为真则 `mutateTrash soft_delete` + `permanent_delete`（**永久删除**）。
- 树从未成功加载（用户在 `loadNoteTree` 尚未返回时就离开）或最近一次加载失败（被清成 `[]`）时，`hasChildren` 恒为 `false`。
- `lib/notes/empty-note.ts` L33 注释「任何一项不确定都保留」，但 `DiscardCheckInput.hasChildren: boolean` 没有「不确定」态，现有接线把「不知道」当成「没有」——违反该约定。
- 唯一现有缓冲是 L658 `!isOnline()` 时不丢弃；但在线状态下的查询失败（RLS / 5xx / 超时）不受此保护。

### 参考实现（同构写法）
- `lib/notes/linked-task-banner-load.ts`（#363）：`nextXAfterLoad({ previous, data, error })` → `{ ..., loadError }`，失败保留 previous；错误 UI 为 `role="alert"` + 「重试」。
- `lib/notes/backlinks-load.ts`（#361）、`components/notes/backlinks.tsx` L293–311：错误条样式 `text-sm text-destructive` + 下划线「重试」按钮，有旧数据时文案后缀「，下方为上次成功加载的…」。
- `page.test.tsx` L49 把 `NoteChildPages` mock 成 `() => null`，新增可选 props 不会影响该 mock。
- `components/notes/` 下**没有** `note-child-pages` 的测试文件。
- Supabase 浏览器客户端未带 `Database` 泛型（`lib/supabase/client.ts`），`data` 行为宽松类型；纯函数用结构化行类型接收即可。

## 步骤 3 ✅ 最小诚实修复

### 3a 新建 `apps/web/lib/notes/note-tree-load.ts`
- `NOTE_TREE_LOAD_ERROR_MESSAGE = "子页面加载失败"`。
- `nextNoteTreeAfterLoad({ previous, data, error })` → `{ notes, loadError, reliable }`：
  成功（无 error）→ `(data ?? []).map(...)` 字段映射与旧行内 map 完全一致（title/icon `|| null`、parent_note_id `|| null`、updated_at 直传），`loadError=null`、`reliable=true`；
  失败 → 原样返回 `previous`（同引用，React 重设跳过重渲染）、`loadError=文案`、`reliable=false`。
- `hasChildrenForDiscard({ notes, noteId, reliable })`：`reliable` 假 → true（不确定当有子页面，保留）；真 → `notes.some(parent_note_id === noteId)`（成功路径不变）。

### 3b 接线 `page.tsx`（5 处小改）
- import `hasChildrenForDiscard, nextNoteTreeAfterLoad`。
- 新增 `noteTreeLoadError` state（L166 附近，null 无错）。
- 新增 `noteTreeReliableRef = useRef(false)`（L276 附近，allNotesRef 旁）。
- `loadNoteTree` 解构 `error`，用 `nextNoteTreeAfterLoad({ previous: allNotesRef.current, data, error })` 计算后落 state + ref；`if (!user) return` 早退保持不变。
- `[noteId]` 丢弃 effect：body 里重置 `noteTreeReliableRef.current = false`（cleanup 先跑、读旧值判旧笔记，body 后跑重置新笔记，顺序天然正确）；cleanup 的 `hasChildren` 改用 `hasChildrenForDiscard({ notes: allNotesRef.current, noteId, reliable: noteTreeReliableRef.current })`。
- `NoteChildPages` 挂载点传 `loadError={noteTreeLoadError}` `onRetry={() => void loadNoteTree()}`。
- 未动：`shouldDiscardEmptyNote`/empty-note.ts、NoteHierarchyBar、NoteMoveDialog、编辑器、Backlinks、LinkedTaskBanner、保存会话、协作、mutateTrash 调用。

### 3c `components/notes/note-child-pages.tsx` + `app/globals.css`
- 新增可选 props `loadError?: string | null`、`onRetry?: () => void`。
- 无 `loadError` 且空列表：渲染与旧版完全一致（裸 `.note-create-child` 按钮，条件改为 `children.length === 0 && !loadError`）。
- `loadError` 且无旧列表：`.note-child-pages` section 内只显示 `role="alert"` 错误条 + 「重试」（不摆「新建子页面」冒充「没有子页面」；重试成功后按钮自然回来）。
- `loadError` 且有旧列表：标题下显示错误条（文案后缀「，显示的是上次加载结果」），列表照常渲染。
- 「重试」仅在传了 `onRetry` 时渲染。globals.css 在子页面样式块后追加 `.note-child-pages-error`（flex 两端对齐、destructive 色、行内下划线重试按钮，覆盖 `.note-child-pages button` 的整行样式；两条规则排在既有规则之后，同特异度后者胜）。
- `page.test.tsx` 对 NoteChildPages 的 `() => null` mock 不受新增可选 props 影响。

## 步骤 4 ✅ 单测
- 新建 `apps/web/lib/notes/note-tree-load.test.ts`（7 用例）：成功替换+字段映射（空 title/icon 转 null）；data null 无 error → 空数组 reliable=true；失败保留 previous（含同引用断言）+loadError+reliable=false；失败后再成功恢复；hasChildrenForDiscard 三态（不可靠 true / 可靠有子 true / 可靠无子 false）。
- 新建 `apps/web/components/notes/note-child-pages.test.tsx`（4 用例，jsdom + createRoot/act，vi.mock next/navigation 与 @/lib/supabase/client）：无错空列表旧行为；错误+空列表显示 alert+重试且无「新建子页面」；错误+旧列表显示后缀与列表；点重试调 onRetry。

## 步骤 5 ✅ 本地验证（全部通过）
- `corepack pnpm -C apps/web exec tsc --noEmit` → exit 0
- `corepack pnpm -C apps/web lint` → exit 0（No ESLint warnings or errors）
- `corepack pnpm -C apps/web exec vitest run` → exit 0，Test Files 242 passed | 1 skipped，Tests 1849 passed | 2 skipped（stderr 的 jsdom `window.focus` / gen-sw 版本告警为既有噪音）
- 单跑两个新文件：`vitest run lib/notes/note-tree-load.test.ts components/notes/note-child-pages.test.tsx` → 2 files / 11 tests 全过

## 步骤 6 ✅ 提交 / PR / CI / 合并
- 提交：`f4957bd` `fix(notes): keep note tree and empty-note discard honest when the tree fails to load`（6 文件：page.tsx、globals.css、note-child-pages.tsx(+test)、note-tree-load.ts(+test)；docs/handoff/* 未入库）。
- PR：https://github.com/joyworkon/Organize/pull/364
- CI（run 39008459872）五项一次全绿，无重跑：verify 3m17s / db-test 1m32s / e2e-test 7m33s / sw-e2e 4m18s / collab-e2e 11m23s。
- `gh pr merge 364 --squash --delete-branch` → master **`d6f9e7d`**；本地与远程 `fix/note-tree-load-honesty` 已删除；`git checkout master && git pull` 已同步。

## 任务完成 ✅
- 剩余事项：无（范围内全部完成）。
- 未做（按任务「勿做」清单）：未改 `shouldDiscardEmptyNote`/empty-note.ts、NoteHierarchyBar、NoteMoveDialog、编辑器、Backlinks、LinkedTaskBanner、保存会话、协作、mutateTrash、DB/RLS/RPC；未做待办/画布/跨 tab 并发新建。
- 可选后续（不在本轮范围）：面包屑 `NoteHierarchyBar` 与 `NoteMoveDialog` 现在在失败时会继续显示上次快照（已比清空诚实），但尚无独立错误提示；若需要可沿同一 `noteTreeLoadError` 透传。
