# 任务：复盘详情页「已关联条目标题」补取失败被静默吞成「没有关联内容」（规划：五狗；执行：ZCode）

**执行 Agent：ZCode（GLM-5.3）**。Codex 约到 2026-10-22 前不可用，故本任务派给 ZCode，不用 Codex / Kimi。

仓库 `/Users/k/Documents/ZCode/Organize`，基线 master `78fa3ed`（#408 share-transfer-candidate-names-load-honesty 已合并）。只做下面这件事，不要扩大范围。

## 背景
`docs/design/migration-plan.md` 测试矩阵「data & network」：失败可重试、不假装成功、状态配文字。#381–#408 已修完多处同类问题。#404 / #405 明确把 **关联条目标题补取**（`linkedTask` / `linkedReading` / `linkedNote` 的 `.single()`）留给后续——本任务只收这一段。

规划方核查（基线 `78fa3ed`，`apps/web/app/(main)/lessons/[id]/page.tsx` 编辑态 `fetchLesson`）：

1. **属实**。lesson 行成功且带有 `data.task_id` / `data.reading_item_id` / `data.note_id` 时，各发一次 `.select("id, title").eq("id", …).single()`（约 189–199 行），**只解构 `data`，丢掉 `error`**；随即 `setLinkedTask((taskData as Task) || null)` 等。查询失败 → data 为 null → linked* 被置 null。
2. **属实**。只读态 UI（约 650–675 行）用 `(linkedTask || linkedReading || linkedNote)` 才渲染「关联内容」区块。三路都失败时整块不出现 → **伪装成这篇复盘没有任何关联内容**，与「lesson 行上明明写着外键」不可区分。
3. **属实**。`#404` / `#405` 已修标签与关联**选项下拉**；本任务不要重做 `detail-tags.ts` / `detail-link-options.ts` / 标签保存 / 三个 Select 选项列表。

## 目标
1. **新增纯函数**：`apps/web/lib/lessons/detail-linked-titles.ts` + `detail-linked-titles.test.ts`（**不要**把逻辑塞进 `detail-link-options.ts`——那是下拉选项列表，形状不同）。
   - 常量 `LESSON_LINKED_TITLES_LOAD_ERROR_MESSAGE = "关联内容加载失败"`。
   - 输入建议（可微调，保持可测）：
     - `ids: { taskId: string | null; readingId: string | null; noteId: string | null }`（来自 lesson 行；空串视为 null）
     - `previous: { task: T | null; reading: R | null; note: N | null }`（上次成功快照；T/R/N 至少含 `id` + `title`；R 可另含 `url`）
     - `task` / `reading` / `note`：`{ data: … | null; error: { message?: string; code?: string } | null }`（无对应 id 时该路可传 `{ data: null, error: null }` 且不应计入失败）
   - `nextLinkedTitlesAfterLoad(...)` → `{ linkedTask, linkedReading, linkedNote, loadError: string | null }`：
     - **无 id** → 该路结果为 `null`（诚实清空，不算失败）。
     - **有 id + 成功**（error 假且 data 非 null）→ 用 data。
     - **有 id + 零行 / 不存在**（建议识别 PostgREST `PGRST116`，或等价「0 rows」）：该路结果 `null`，**单独不算 loadError**（关联目标已删是真·无链接）。
     - **有 id + 其它失败**：该路优先保留 `previous`（且 `previous.id === id`），否则给最小 stub（task/note：`{ id, title: null }`；reading：`{ id, title: null, url: "" }` 或页面已有字段的最小可渲染形状），并计入失败。
     - 任一路「其它失败」→ `loadError` = 首个非空 `error.message`（trim 后空则回退常量）；全无此类失败 → `loadError = null`。
   - 单测至少 6 个：三路成功替换清错；仅 task 网络失败保留 previous.task、另两路更新并有 loadError；PGRST116 → 该路 null 且无 loadError；无 id → null 且不看 error；首屏 previous 空 + 失败 → stub + loadError；message 空白回退常量。
2. **页面改动**（仅 `app/(main)/lessons/[id]/page.tsx`）：
   - 新增 `linkedTitlesLoadError` state（与已有 `tagsLoadError` / `linkOptionsLoadError` **分开**）。
   - 用 `useRef` 存上次成功的 `{ task, reading, note }` 快照（切 `lessonId` 时清空）。
   - `fetchLesson` 里三路 `.single()`：**解构 error**；把 ids + previous + 三路结果交给纯函数；`setLinkedTask` / `setLinkedReading` / `setLinkedNote` / `setLinkedTitlesLoadError`；无 loadError 时同步 ref。
   - lesson 行失败走 `setMissing(true)` 时：顺带清空三 linked*、loadError、ref（保持与「无这篇复盘」一致）。
   - **只读态 UI**：`linkedTitlesLoadError` 非空时在「关联内容」附近（或原区块位置）显示 `role="alert"` + `text-xs text-destructive` 文案（常量即可）+「重试」按钮（调 `fetchLesson`）。有任一 linked* **或** loadError 时都要能看到该区域——不得在失败时整块消失。有 stub/旧快照时保留芯片；样式只用少量 Tailwind，**不改 `globals.css`**。
   - 编辑态三个 Select / `linkTaskId` 等**不要**为了本任务大改；只读芯片是主要撒谎点。
3. **勿做**：不改 `detail-tags.ts` / `detail-link-options.ts` / 标签保存 / 关联选项下拉 / `list-load.ts` / 复盘列表 / TagSelector / e2e / 其它页面；不改 `lessonError → setMissing` 的主语义。

## 执行步骤（按顺序，一步做完再做下一步）
1. `git checkout master && git pull origin master`（osxkeychain 挂起就用 `git -c 'credential.helper=!gh auth git-credential' pull origin master`），确认 HEAD 为 `78fa3ed` 或更新；`git checkout -b fix/lesson-detail-linked-titles-load-honesty`。**提交时只 add 本任务业务文件与本目录 PROGRESS.md**；其它未跟踪 `docs/handoff/*` 以及别的目录里未提交的 PROGRESS.md 改动保持不动。
2. 核对背景 1–3 是否属实，结果写入 PROGRESS.md。若已修好则说明并停止。
3. 新增 `lib/lessons/detail-linked-titles.ts` + 单测；再薄改 `lessons/[id]/page.tsx`。
4. 本地验证（仓库根目录）：
   - `corepack pnpm -C apps/web exec tsc --noEmit`
   - `corepack pnpm -C apps/web lint`
   - `corepack pnpm -C apps/web exec vitest run`（全量）
   记录退出码与 vitest 通过数（基线 **2070 passed / 2 skipped**，本任务应至少 +6）。不在本地跑 e2e。
5. 提交 → push → `gh pr create` → 等 CI 五项（verify / db-test / e2e-test / sw-e2e / collab-e2e）全绿 → `gh pr merge --squash --delete-branch` → 本地切回 master 并 pull。不 force push、不直推 master。每步追加 PROGRESS.md。CI 若失败：看日志修复后再推（普通 push），同一失败修两次仍不行就写 HANDOFF.md 退出。gh/GitHub API 偶发 EOF 属网络抖动，间隔重试即可。合并时若本地 PROGRESS.md 未提交改动卡住切分支：先 stash 本文件再切 master / 删分支，最后 stash pop。
6. **合并后不要再开只改 PROGRESS.md 的文档 PR**：合并后的最终状态写进本地 PROGRESS.md 即可（保持未提交），然后**退出进程**。

## 完成定义
- PR 已 squash 合并进 master，本地 master 已同步，进程已退出。
- 复盘详情页已关联条目标题补取失败时显示错误 + 重试，不再整块消失伪装成「没有关联内容」；失败时尽量保留上次成功芯片或 stub。
- 新增纯函数 + 单测；未改勿做清单里的文件；PGRST116（目标已删）不记为 loadError。
- tsc / lint / vitest 全绿；CI 五项全绿。

## 额度/限流
若额度剩约 3% 或遇限流/配额报错：写 HANDOFF.md + PROMPT.md（含已完成步骤、未完成步骤、确切文件与命令）后退出，不要硬撑。
