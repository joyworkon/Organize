# 任务：笔记列表页两处加载失败被静默吞掉——标签筛选查询失败显示「没有找到」、移动对话框的笔记树失败显示空候选（规划：五狗；执行：ZCode）

仓库 /Users/k/Documents/ZCode/Organize，基线 master `6222865`（#380 已合并）。只做下面这件事，不要扩大范围。

## 背景
`docs/design/migration-plan.md` 测试矩阵「data & network」：失败可重试、不假装成功、状态配文字。#365 已让**笔记详情页**的面包屑和移动对话框在笔记树加载失败时诚实提示（`lib/notes/note-tree-load.ts` 的 `nextNoteTreeAfterLoad`，`NoteMoveDialog` 的 `loadError` / `onRetry` props）。规划方核查发现**笔记列表页** `apps/web/app/(main)/notes/page.tsx` 还有两处同类问题：

1. `fetchNotes` 里按标签筛选时（约 192–204 行）：`const { data: tagRows } = await supabase.from("note_tags").select("note_id").in("tag_id", selectedTagIds)`，**不看 error**。查询失败时 `tagRows` 为 null → 直接 `setNotes([])`，页面显示「没有找到匹配的笔记 / 换个关键词或筛选条件试试」，把加载失败伪装成「筛选结果为空」。
2. `loadAllNotes`（约 314–334 行）：`const { data } = await supabase.from("notes").select("id, title, icon, parent_note_id, updated_at")...`，**不看 error**，失败时 `setAllNotes([])` 冲掉上次成功快照。列表页的 `<NoteMoveDialog>`（约 1119–1133 行）用 `allNotes` 做候选，且**没传** `loadError` / `onRetry`，于是失败时对话框显示没有可选的父页面，像是「没有别的页面」。

## 目标
1. 标签筛选查询失败 → 走与主查询失败**相同**的失败分支：在线时 `setLoadError(...)` + 现有同款 destructive toast「加载笔记列表失败」；离线时不弹 toast（与主查询一致）；**不** `setNotes([])`（保留旧列表）；`setLoading(false)` 照常；仍受 `reqIdRef` 过期请求保护。查询成功但确实 0 行时，行为保持现状（`setNotes([])`，显示「没有找到匹配的笔记」）。
2. `loadAllNotes` 改为解构 `{ data, error }`，用 `nextNoteTreeAfterLoad({ previous: <上次成功快照>, data, error })` 计算：失败时保留上次快照，新增 state（如 `allNotesLoadError`）记录错误；成功清错。读取「上次快照」要避免闭包旧值（参照详情页 `allNotesRef` 的做法）。列表页不涉及空笔记丢弃，`plan.reliable` 用不到就不接。
   列表页显示给用户的错误文字用「笔记树加载失败」（不要用 helper 默认的「子页面加载失败」，那是详情页语境）；做法自选（例如 `plan.loadError ? "笔记树加载失败" : null`），不要改 helper 本身的默认文案。
3. 列表页 `<NoteMoveDialog>` 传 `loadError={allNotesLoadError}` 和 `onRetry={() => void loadAllNotes()}`。对话框组件本身**不改**。

## 执行步骤（按顺序，一步做完再做下一步）
1. `git checkout master && git pull origin master`（osxkeychain 挂起就用 `git -c 'credential.helper=!gh auth git-credential' pull origin master`），确认 HEAD 为 `6222865` 或更新；`git checkout -b fix/notes-list-load-honesty`。
2. 读 `apps/web/app/(main)/notes/page.tsx`、`apps/web/lib/notes/note-tree-load.ts`、`apps/web/components/notes/note-move-dialog.tsx`、以及详情页 `apps/web/app/(main)/notes/[id]/page.tsx` 的 `loadNoteTree`（约 330–347 行），逐条核对上面背景 1、2 是否属实，写进 PROGRESS.md。若与描述不符（例如已被修过），停下写 PROGRESS.md + HANDOFF.md 退出，交给规划方。
3. 按「目标 1–3」做最小修改，只改 `apps/web/app/(main)/notes/page.tsx`。如需把标签筛选的判定抽成纯函数以便单测，可放进同目录 `page-utils.ts`（已有 `page-utils.test.ts`）。
   **勿做**：不改 `note-move-dialog.tsx`、`note-tree-load.ts` 的行为与默认文案、`NoteHierarchyBar`、详情页、分组/收藏/标签栏的现有加载逻辑、离线队列回放、DB schema/RLS/RPC、`globals.css`、视觉布局。
4. 测试（不新装依赖）：
   - 若抽了纯函数，在 `page-utils.test.ts` 补用例：标签查询 error → 走失败分支、不清空；data 为空数组且无 error → 清空（现状）；有行 → 返回去重后的 scopedIds。
   - 若页面层不易单测，在 PROGRESS.md 写明原因并逐分支说明逻辑；`nextNoteTreeAfterLoad` 已有单测，不必重复。
   - 已有测试（`note-move-dialog.test.tsx` 等）全部保持通过。
5. 本地验证并把命令与退出码写进 PROGRESS.md（仓库根目录跑）：
   - `corepack pnpm -C apps/web exec tsc --noEmit`
   - `corepack pnpm -C apps/web lint`
   - `corepack pnpm -C apps/web exec vitest run`（记录 passed/skipped；基线 1923 passed / 2 skipped，只能多不能少，不能有失败）
   - **不要在本地跑 e2e**（会占用 3000 端口上的服务）。
6. 提交（如 `fix(notes): surface tag-filter and note-tree load failures on notes list`），只 add 本次改动的代码/测试文件（`docs/handoff/*` 保持未跟踪）；push 分支（osxkeychain 挂起就用一次性 `git -c 'credential.helper=!gh auth git-credential' push -u origin <分支>`，不改全局配置），`gh pr create`，正文写清问题、改法、测试。
   等 CI 五项（verify/db-test/e2e-test/sw-e2e/collab-e2e）全绿后 `gh pr merge --squash --delete-branch`，再 `git checkout master && git pull` 同步。
   - CI 失败先看真实日志修；与改动无关的已知失败（collab-e2e synced-block 双浏览器 flake、Docker Hub 限流）可只重跑该 job 一次，并在 PROGRESS.md 写明判定依据；仍失败就停下写 HANDOFF.md 交给规划方。

## 禁止
不 force push、不直推 master、不改 3000/3200 端口上的服务、不动 .env、不写密钥、不改 DB schema/RLS/RPC SQL、不改其它无关文件、不做画布、不做跨 tab 并发新建。

## 额度与交接（必须遵守）
- 每完成一个步骤，就把进度追加写到 `docs/handoff/notes-list-load-honesty-2026-10-17/PROGRESS.md`（做了什么、当前分支/提交、下一步）。
- 若你能查到自己的额度，剩余 ≤5% 时开始准备交接，≤3% 时立即停新工作。
- 一旦遇到额度/限流/配额类报错，立刻停止编码，写同目录 `HANDOFF.md`（目标、分支、HEAD、已完成、未完成、验证结果、下一步）和可直接粘贴的 `PROMPT.md`，然后退出。（BigModel 504 Gateway Timeout 是可重试的网络错误，不算额度问题。）

## 结束汇报（中文）
做了什么、分支/提交/PR 链接、各验证命令结果、CI 结果、是否合并、剩余事项。
