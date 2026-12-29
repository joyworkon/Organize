# 任务：复盘「新建」态全部标签列表加载失败被静默吞成「没有标签」（规划：五狗；执行：ZCode）

**执行 Agent：ZCode（GLM-5.3）**。Codex 约到 2026-10-22 前不可用，故本任务派给 ZCode，不用 Codex / Kimi。

仓库 `/Users/k/Documents/ZCode/Organize`，基线 master `56640fe`（#409 lesson-detail-linked-titles-load-honesty 已合并）。只做下面这件事，不要扩大范围。

## 背景
`docs/design/migration-plan.md` 测试矩阵「data & network」：失败可重试、不假装成功、状态配文字。#404 已修**编辑态** `fetchLesson` 的 tags / lesson_tags 加载与保存 skip；TASK 明确把 **新建模式 `loadOptions` / `loadNewOptions`** 留给后续。#405 已让新建态三个关联下拉走 `nextLinkOptionsAfterLoad`；**唯独 tags 全量查询仍丢 error**。

规划方核查（基线 `56640fe`，`apps/web/app/(main)/lessons/[id]/page.tsx`）：

1. **属实**。`loadNewOptions`（约 267–284 行）里 `Promise.all` 的 tags 路只解构 `data: tagsData`，随即 `setAllTags((tagsData || []) as Tag[])`。查询失败 → `allTags = []` → TagSelector 选项空，**伪装成用户一个标签都没有**。
2. **属实**。同函数里 tasks / readings / notes 已接 `applyLinkOptions(nextLinkOptionsAfterLoad(...))`（#405）；链接选项失败有 `linkOptionsLoadError` + 重试（`isNew ? loadNewOptions() : fetchLesson()`）。tags 没有对等处理。
3. **属实**。编辑态已有 `tagsLoadError` state 与 `role="alert"` 错误行（约 567–574、677–683 行），但编辑态 tags 重试按钮写死 `onClick={() => fetchLesson()}`，新建态若置了 `tagsLoadError` 点重试会误打 `fetchLesson`（新建无 lesson 行可拉）。链接选项重试已按 `isNew` 分支，tags 重试应对齐。

## 目标
1. **扩展纯函数**（优先改 `apps/web/lib/lessons/detail-tags.ts` + 对应单测，**不要**新建第三个 tags 文件）：
   - 新增 `nextAllTagsAfterLoad({ previous, data, error })` → `{ tags: Tag[]; loadError: string | null }`（与 countdown / note-tree 同构）：
     - `error` 非空 **或** `data === null` → `tags = previous`（保留上次成功快照；首屏 previous 为空数组），`loadError` = `error?.message?.trim()` 或回退 `LESSON_TAGS_LOAD_ERROR_MESSAGE`。
     - 成功 → `tags = data`（允许真空数组），`loadError = null`。
   - 单测至少 4 个：成功替换并清错；失败保留 previous + loadError；message 空白回退常量；`data: null` 无 error 也算失败。
   - **不要**改 `resolveLessonTagsAfterLoad` / `planLessonTagSave` 的既有语义（编辑态仍走它们）。
2. **页面改动**（仅 `app/(main)/lessons/[id]/page.tsx`）：
   - `loadNewOptions`：tags 查询解构 `error: tagsError`；结果交 `nextAllTagsAfterLoad({ previous: allTags` 用 ref 读 previous，避免把 allTags 塞进 deps 造成循环；或与 link options 一样用 `useRef` 存上次成功 allTags 快照）`，data, error })`；`setAllTags` + `setTagsLoadError`；无错时同步 ref。
   - **不要**在新建态伪造 `lesson_tags` 去调 `resolveLessonTagsAfterLoad`（那会把 allTags 滤成空「已选标签」）。
   - 编辑态 `fetchLesson` 标签路径**不动**（已由 #404 覆盖）。
   - 编辑表单里 tags 的「重试」按钮改为 `onClick={() => (isNew ? loadNewOptions() : fetchLesson())}`（与 linkOptions 重试一致）。只读态 tags 重试仍只调 `fetchLesson`（新建不会进只读）。
   - 新建态错误文案：`tagsLoadError` 非空时仍用 `LESSON_TAGS_LOAD_ERROR_MESSAGE`；后缀「，保存时不会改动已有标签」在 **`isNew` 时省略或改成「，请重试后再选标签」**（新建没有已有 lesson_tags 可保护，别撒谎）。
   - 新建 `handleSave` 在 `selectedTags.length > 0` 时 insert lesson_tags 的行为可保持；本任务不强制用 `planLessonTagSave`（新建无「删光已有标签」风险）。可选：若 `tagsLoadError` 且 `selectedTags` 为空则无需额外提示。
3. **勿做**：不改 `detail-link-options.ts` / `detail-linked-titles.ts` / `list-load.ts` / TagSelector / 复盘列表 / e2e / 其它页面；不改编辑态 `fetchLesson` 标签主路径；不改 `globals.css`；不新增依赖。

## 执行步骤（按顺序，一步做完再做下一步）
1. `git checkout master && git pull origin master`（osxkeychain 挂起就用 `git -c 'credential.helper=!gh auth git-credential' pull origin master`），确认 HEAD 为 `56640fe` 或更新；`git checkout -b fix/lesson-detail-new-tags-load-honesty`。**提交时只 add 本任务业务文件与本目录 PROGRESS.md**；其它未跟踪 `docs/handoff/*` 以及别的目录里未提交的 PROGRESS.md 改动保持不动。
2. 核对背景 1–3 是否属实，结果写入 PROGRESS.md。若已修好则说明并停止。
3. 在 `detail-tags.ts` 增加 `nextAllTagsAfterLoad` + 单测；再薄改 `lessons/[id]/page.tsx`。
4. 本地验证（仓库根目录）：
   - `corepack pnpm -C apps/web exec tsc --noEmit`
   - `corepack pnpm -C apps/web lint`
   - `corepack pnpm -C apps/web exec vitest run`（全量）
   记录退出码与 vitest 通过数（基线 **2080 passed / 2 skipped**，本任务应至少 +4）。不在本地跑 e2e。
5. 提交 → push → `gh pr create` → 等 CI 五项（verify / db-test / e2e-test / sw-e2e / collab-e2e）全绿 → `gh pr merge --squash --delete-branch` → 本地切回 master 并 pull。不 force push、不直推 master。每步追加 PROGRESS.md。CI 若失败：看日志修复后再推（普通 push），同一失败修两次仍不行就写 HANDOFF.md 退出。gh/GitHub API 偶发 EOF 属网络抖动，间隔重试即可。合并时若本地 PROGRESS.md 未提交改动卡住切分支：先 stash 本文件再切 master / 删分支，最后 stash pop。
6. **合并后不要再开只改 PROGRESS.md 的文档 PR**：合并后的最终状态写进本地 PROGRESS.md 即可（保持未提交），然后**退出进程**。

## 完成定义
- PR 已 squash 合并进 master，本地 master 已同步，进程已退出。
- 新建复盘时 tags 全量加载失败显示错误 + 重试（调 `loadNewOptions`），不再把 TagSelector 伪装成「一个标签都没有」；失败时尽量保留上次成功的 allTags。
- `nextAllTagsAfterLoad` + 单测；未改勿做清单里的文件；编辑态 #404 行为不变。
- tsc / lint / vitest 全绿；CI 五项全绿。

## 额度/限流
若额度剩约 3% 或遇限流/配额报错：写 HANDOFF.md + PROMPT.md（含已完成步骤、未完成步骤、确切文件与命令）后退出，不要硬撑。
