# PROGRESS — notes-list-load-honesty

## 步骤 1：同步 master、建分支 ✅

- `git checkout master && git pull origin master` → Already up to date，HEAD = `6222865`（与任务基线一致，#380 已合并）。
- `git checkout -b fix/notes-list-load-honesty`，当前分支 `fix/notes-list-load-honesty`。

## 步骤 2：核对背景 1、2 ✅（均属实，未被修过）

逐条核对 `apps/web/app/(main)/notes/page.tsx`（master@6222865）：

1. **属实**（`fetchNotes`，现约 192–204 行）：
   ```ts
   const { data: tagRows } = await supabase.from("note_tags").select("note_id").in("tag_id", selectedTagIds);
   if (!tagRows || tagRows.length === 0) { setNotes([]); setLoading(false); return; }
   ```
   不看 error。查询失败时 `tagRows` 为 null → 走 `setNotes([])` 早退；此时 `selectedTagIds.length > 0`，
   页面 EmptyState 显示「没有找到匹配的笔记 / 换个关键词或筛选条件试试」——加载失败被伪装成「筛选结果为空」。确认。
2. **属实**（`loadAllNotes`，现约 314–334 行）：`const { data } = await ...` 不解构 error，失败时 `(data || [])` 把 `setAllNotes([])` 冲掉上次成功快照。
   列表页 `<NoteMoveDialog>`（现约 1118–1134 行）只传 `notes={allNotes}`，未传 `loadError` / `onRetry`
   （组件 `note-move-dialog.tsx` 已支持这两个 props——#365 详情页接入时加的），失败时对话框只显示「顶层笔记」+「没有匹配的页面」。确认。

参照物确认：

- `lib/notes/note-tree-load.ts` 的 `nextNoteTreeAfterLoad({ previous, data, error })`：成功替换+清错、失败保留 previous（同引用跳过重渲染）；默认错误文案 `NOTE_TREE_LOAD_ERROR_MESSAGE = "子页面加载失败"`（不改）。`plan.reliable` 只服务详情页空笔记丢弃，列表页不接。
- 详情页 `apps/web/app/(main)/notes/[id]/page.tsx` 约 330–347 行 `loadNoteTree` + 275 行 `allNotesRef = useRef<NoteTreeItem[]>([])` + 635–636 行 effect 同步 —— 列表页照此模式。
- `note-tree-load.test.ts` 已存在（helper 已有单测，不重复）。

下一步：步骤 3，只改 `apps/web/app/(main)/notes/page.tsx`（+ 可选 `page-utils.ts` 纯函数与 `page-utils.test.ts` 用例）。

## 步骤 3–4：按目标 1–3 最小修改 + 补测试 ✅

分支 `fix/notes-list-load-honesty`（基于 master@6222865），只改三个文件：

- `apps/web/app/(main)/notes/page-utils.ts`：新增纯函数 `planTagFilter({ data, error })` →
  `TagFilterPlan` 三态（failed / empty / ok+去重 scopedIds），判定与原 `!tagRows || tagRows.length === 0` 的清空语义对齐（无 error 才可能 empty）。
- `apps/web/app/(main)/notes/page.tsx`：
  - **目标 1**（fetchNotes 标签筛选分支）：解构 `{ data: tagRows, error: tagError }`，接 `planTagFilter`。
    `failed` → 与主查询失败分支同款：reqId 过期保护 → 在线时 `setLoadError(tagError?.message || "加载笔记列表失败")` + destructive toast「加载笔记列表失败」，离线不弹也不设错（与主查询 `else if (error && isOnline())` 一致）；**不** `setNotes([])` 保留旧列表；`setLoading(false)` 后 return。
    `empty` → 现状行为保持：`setNotes([])` 显示「没有找到匹配的笔记」；额外 `setLoadError(null)`——否则上一次失败留下的 loadError 会让空结果显示成「笔记列表加载失败」EmptyState，违背任务要求的显示契约。
    `ok` → `scopedIds = plan.scopedIds`（去重逻辑原样搬进纯函数）。
  - **目标 2**（loadAllNotes）：解构 `{ data, error }`，`nextNoteTreeAfterLoad({ previous: allNotesRef.current, data, error })`
    计算快照（失败保留上次成功快照，同引用跳过重渲染）；新增 `allNotesRef`（详情页同款 ref + effect 同步，避免闭包旧值）与 `allNotesLoadError` state；
    错误文案用 `plan.loadError ? "笔记树加载失败" : null`（不改 helper 默认文案「子页面加载失败」）；`plan.reliable` 列表页用不到，未接。
  - **目标 3**：`<NoteMoveDialog>` 传 `loadError={allNotesLoadError}` 和 `onRetry={() => void loadAllNotes()}`。对话框组件未改。
- `apps/web/app/(main)/notes/page-utils.test.ts`：新增 `planTagFilter` 三个用例（error→failed 不清空；空数组/null 无 error→empty 现状；有行→去重 scopedIds）。

页面层逻辑分支说明（页面组件不易单测的原因：fetchNotes 依赖 supabase client、reqIdRef、toast 与多个 state，仓库对 page.tsx 无组件级测试先例）：
- 标签 failed：reqId 过期直接 return（新请求接管）；在线才设 loadError+toast（对齐主查询）；不 setNotes；setLoading(false)。
- 标签 empty：reqId 过期 return；setLoadError(null)+setNotes([])+setLoading(false)。
- 标签 ok：主查询照常 `.in("id", scopedIds)`，成功分支自带 `setLoadError(null)`。
- loadAllNotes：成功→替换快照+清错；失败→保留 previous+设「笔记树加载失败」。

## 步骤 5：本地验证 ✅（仓库根目录跑，退出码如下）

- `corepack pnpm -C apps/web exec tsc --noEmit` → exit 0
- `corepack pnpm -C apps/web lint` → exit 0（No ESLint warnings or errors）
- `corepack pnpm -C apps/web exec vitest run` → exit 0，**1926 passed | 2 skipped**（基线 1923 passed / 2 skipped，+3 为本次新增用例；无失败。日志尾部 "Error: Not implemented: window.focus" 是 jsdom 对既有 notifications-click 测试的噪声输出，不影响结果）
- e2e 按任务要求未在本地跑。

下一步：步骤 6，提交 → push → 开 PR → 等 CI 五项全绿 → squash 合并。

## 步骤 6：提交、PR、CI、合并 ✅（任务完成）

- 提交 `95a3cfc`（只 add 三个改动文件，docs/handoff/* 保持未跟踪），push 分支 `fix/notes-list-load-honesty`。
- PR **#381**：https://github.com/joyworkon/Organize/pull/381（正文含问题、改法、测试）。
- CI 五项全绿（run 39068309852）：
  - verify：pass（3m17s）
  - db-test：pass（1m26s）
  - e2e-test：pass（8m47s）
  - sw-e2e：pass（4m13s）
  - collab-e2e：pass（11m20s）
- `gh pr merge 381 --squash --delete-branch` → master **`15f3acf`**（fix(notes): surface tag-filter and note-tree load failures on notes list (#381)）。
- 本地 `git checkout master && git pull` 已同步；本地/远程特性分支均已删除（`git fetch --prune` 清掉了残留跟踪引用）。

无剩余事项。无额度/限流报错，未写 HANDOFF.md / PROMPT.md。
