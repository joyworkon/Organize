# 任务：任务详情页「打开便签」读取子任务失败时静默建出缺子任务的便签（规划：五狗；执行：ZCode）

**执行 Agent：ZCode（GLM-5.3）**。Codex 约到 2026-10-22 前不可用，故本任务派给 ZCode，不用 Codex / Kimi。

仓库 `/Users/k/Documents/ZCode/Organize`，基线 master `391bf34`（#410 lesson-detail-new-tags-load-honesty 已合并）。只做下面这件事，不要扩大范围。

## 背景
`docs/design/migration-plan.md` 测试矩阵「data & network」：失败可重试、不假装成功、状态配文字。#381–#410 已修完多处「加载失败伪装成空」的同类问题。

规划方核查（基线 `391bf34`，`apps/web/app/(main)/tasks/[id]/page.tsx`）：

1. **属实**。`handleOpenNote`（约 369–400 行）在任务还没有 `note_id` 时，先查 `task_checklists`，但只解构 `{ data: checklistRows }`，随即 `buildTaskNoteContent(task, checklistRows || [])` 并 insert 新便签。查询失败 → 子任务按空数组处理 → **静默建出一条不含子任务清单的便签并关联到任务**，用户以为子任务没被预填，而且 `note_id` 已落库，之后再点「打开便签」只会进这条残缺便签，没有机会重新预填。
2. 预填逻辑在 `apps/web/lib/tasks/note-prefill.ts`（`buildTaskNoteContent`，已有单测 `note-prefill.test.ts`）；防重入在 `lib/tasks/note-link.ts`（`claimTaskNoteCreation` / `releaseTaskNoteCreation`，`finally` 里释放）。
3. 正确行为：子任务读取失败时**不创建便签**，toast 报错让用户重试（失败可重试、不假装成功）。

## 目标
1. **纯函数**（放进 `apps/web/lib/tasks/note-prefill.ts`，不要新建文件；单测写进 `note-prefill.test.ts`）：
   - 导出常量 `TASK_NOTE_CHECKLIST_LOAD_ERROR_MESSAGE = "读取子任务失败，便签未创建，请重试"`。
   - 导出 `resolveTaskNoteChecklistLoad({ data, error })` → `{ ok: true; rows: Pick<TaskChecklist, "content" | "is_completed">[] } | { ok: false; message: string }`：
     - `error` 非空 **或** `data === null/undefined` → `{ ok: false, message: TASK_NOTE_CHECKLIST_LOAD_ERROR_MESSAGE }`。
     - 成功 → `{ ok: true, rows: data }`（允许真空数组：任务本来就没有子任务时照常建便签）。
   - 单测至少 4 个：成功带行；成功空数组仍 ok；有 error → 失败且 message 为常量；`data: null` 无 error 也算失败。
   - **不要**改 `buildTaskNoteContent` 的既有语义与既有单测。
2. **页面改动**（仅 `app/(main)/tasks/[id]/page.tsx` 的 `handleOpenNote`）：
   - `task_checklists` 查询解构 `error: checklistError`，交 `resolveTaskNoteChecklistLoad`。
   - 失败 → `toast({ title: TASK_NOTE_CHECKLIST_LOAD_ERROR_MESSAGE, variant: "destructive" })` 并 `return`（**不 insert notes、不写 note_id、不导航**；`finally` 照常释放防重入）。
   - 成功 → 用 `rows` 调 `buildTaskNoteContent`，其余流程（insert、applyTaskUpdate 关联、导航）保持原样。
3. **勿做**：不改 `components/tasks/task-inline-detail.tsx`（它用已加载的 checklists state，另案处理）；不改 `note-link.ts`、`atomic-update.ts`、`task-detail-load.ts`；不改「保存为模板」「创建副本」等其它 handler；不改 e2e / globals.css；不新增依赖。

## 执行步骤（按顺序，一步做完再做下一步）
1. `git checkout master && git pull origin master`（osxkeychain 挂起就用 `git -c 'credential.helper=!gh auth git-credential' pull origin master`），确认 HEAD 为 `391bf34` 或更新；`git checkout -b fix/task-note-checklist-load-honesty`。**提交时只 add 本任务业务文件与本目录 PROGRESS.md**；其它未跟踪 `docs/handoff/*` 以及别的目录里未提交的 PROGRESS.md 改动保持不动。
2. 核对背景 1–3 是否属实，结果写入 PROGRESS.md。若已修好则说明并停止。
3. 在 `note-prefill.ts` 增加常量 + `resolveTaskNoteChecklistLoad` + 单测；再薄改 `tasks/[id]/page.tsx` 的 `handleOpenNote`。
4. 本地验证（仓库根目录）：
   - `corepack pnpm -C apps/web exec tsc --noEmit`
   - `corepack pnpm -C apps/web lint`
   - `corepack pnpm -C apps/web exec vitest run`（全量）
   记录退出码与 vitest 通过数（基线 **2085 passed / 2 skipped**，本任务应至少 +4）。不在本地跑 e2e。
5. 提交 → push → `gh pr create` → 等 CI 五项（verify / db-test / e2e-test / sw-e2e / collab-e2e）全绿 → `gh pr merge --squash --delete-branch` → 本地切回 master 并 pull。不 force push、不直推 master。每步追加 PROGRESS.md。CI 若失败：看日志修复后再推（普通 push），同一失败修两次仍不行就写 HANDOFF.md 退出。gh/GitHub API 偶发 EOF / HTTP 499 / tls 错误属网络抖动，间隔重试即可。合并时若本地 PROGRESS.md 未提交改动卡住切分支：先 stash 本文件再切 master / 删分支，最后 stash pop；远端分支没删掉就 `git push origin --delete <分支>` 补删。
6. **合并后不要再开只改 PROGRESS.md 的文档 PR**：合并后的最终状态写进本地 PROGRESS.md 即可（保持未提交），然后**退出进程**。

## 完成定义
- PR 已 squash 合并进 master，本地 master 已同步，进程已退出。
- 任务详情页「打开便签」在子任务读取失败时不再建出残缺便签：toast「读取子任务失败，便签未创建，请重试」，不 insert、不关联、不导航；成功（含无子任务）行为不变。
- `resolveTaskNoteChecklistLoad` + 常量 + 至少 4 个单测；未改勿做清单里的文件。
- tsc / lint / vitest 全绿；CI 五项全绿。

## 额度/限流
若额度剩约 3% 或遇限流/配额报错：写 HANDOFF.md + PROMPT.md（含已完成步骤、未完成步骤、确切文件与命令）后退出，不要硬撑。
