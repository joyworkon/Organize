# 任务：复盘详情页标签加载失败被吞成「没有标签」，编辑保存时还会把已有标签全删掉（规划：五狗；执行：ZCode）

**执行 Agent：ZCode（GLM-5.3）**。Codex 约到 2026-10-22 前不可用，故本任务派给 ZCode，不用 Codex / Kimi。

仓库 `/Users/k/Documents/ZCode/Organize`，基线 master `13336da`（#403 share-transfer-candidates-load-honesty 已合并）。只做下面这件事，不要扩大范围。

## 背景
`docs/design/migration-plan.md` 测试矩阵「data & network」：失败可重试、不假装成功、状态配文字。#381–#403 已修完多处同类问题（含 #388 复盘列表 `lib/lessons/list-load.ts`）。复盘**详情页**还有一处更严重的：加载失败不仅撒谎，还会导致数据丢失。

规划方核查（基线 `13336da`，`apps/web/app/(main)/lessons/[id]/page.tsx`）：

1. **标签加载吞错**（`fetchLesson` 内约 164–168 行）：`const { data: tagLinks } = await supabase.from("lesson_tags").select("tag_id").eq("lesson_id", lessonId);` 丢掉 `error`，`(tagLinks || [])` → 失败时 `selectedTags = []`、`loadedTags = []`，页面显示成「这条复盘没有标签」。同样，顶部 `Promise.all` 里的 `tags`（全部标签）查询失败也会让 `tagsData` 为空，进而 `lessonTags` 为空。
2. **保存时数据丢失**（`handleSave` 约 255–269 行）：编辑已有复盘时无条件 `await supabase.from("lesson_tags").delete().eq("lesson_id", lessonId)`，再按 `selectedTags` 重新插入。若第 1 点加载失败（selectedTags 被错误地置空），用户改个标题点保存 → **该复盘的全部标签被删掉**。另外 delete / insert 的 `error` 都被忽略。
3. 关联任务/资料/笔记标题补取（约 151–162 行）失败只是不显示链接，**本任务不改**。`lessonError → setMissing(true)` **本任务不改**。新建模式（`isNew`）的 `loadOptions` **本任务不改**。

## 目标
1. **新增纯函数**：`apps/web/lib/lessons/detail-tags.ts` + `detail-tags.test.ts`（`lib/lessons/` 已存在）。
   - `LESSON_TAGS_LOAD_ERROR_MESSAGE = "标签加载失败"`。
   - `resolveLessonTagsAfterLoad({ allTags, allTagsError, links, linksError })` → `{ tags: Tag 子集[]; loadError: string | null }`：任一 error 为真 → `tags = []`、`loadError = 错误文案`；否则按 links 的 tag_id 从 allTags 过滤（保持 allTags 顺序）、`loadError = null`。
   - `planLessonTagSave({ tagsLoadError, selectedTagIds })` → `{ kind: "skip" } | { kind: "replace"; tagIds: string[] }`：`tagsLoadError` 非空 → `skip`（不碰 lesson_tags，保留库里原有标签）；否则 `replace`。
   - 单测至少 6 个：正常过滤、links 空 → 空无错、allTagsError → 错误、linksError → 错误、plan 有错 → skip、plan 无错 → replace（含空数组）。
2. **页面改动**（仅 `app/(main)/lessons/[id]/page.tsx`）：
   - 新增 `tagsLoadError` state。`fetchLesson` 里接住 `tags` 与 `lesson_tags` 两个查询的 `error`，交给 `resolveLessonTagsAfterLoad`；成功时照旧 set selectedTags / loadedTags 并清错。
   - 标签区域（编辑与查看两处显示标签的地方）：`tagsLoadError` 非空时显示 `role="alert"` 小字错误行（`text-xs text-destructive`，文案如「标签加载失败，保存时不会改动已有标签」）+「重试」按钮（重新调用 `fetchLesson` 或只重载标签都可）。
   - `handleSave`（非新建）：用 `planLessonTagSave`；`skip` 时不执行 lesson_tags 的 delete/insert；`replace` 时照旧，但 delete / insert 的 `error` 若存在要 `toast({ title: "标签保存失败", variant: "destructive" })`（复盘正文已保存，仍可跳转）。新建模式行为不变。
   - 样式只用少量 Tailwind；**不改 `globals.css`**。
3. **勿做**：不改复盘列表页 / `lib/lessons/list-load.ts` / TagSelector 组件 / 关联条目补取 / missing 判定 / 新建模式 loadOptions / e2e / 其它页面。

## 执行步骤（按顺序，一步做完再做下一步）
1. `git checkout master && git pull origin master`（osxkeychain 挂起就用 `git -c 'credential.helper=!gh auth git-credential' pull origin master`），确认 HEAD 为 `13336da` 或更新；`git checkout -b fix/lesson-detail-tags-load-honesty`。**提交时只 add 本任务业务文件与本目录 PROGRESS.md**；其它未跟踪 `docs/handoff/*` 以及别的目录里未提交的 PROGRESS.md 改动保持不动。
2. 核对背景 1–3 是否属实，结果写入 PROGRESS.md。若已修好则说明并停止。
3. 新增 `lib/lessons/detail-tags.ts` + 单测；再改 `lessons/[id]/page.tsx`。
4. 本地验证（仓库根目录）：
   - `corepack pnpm -C apps/web exec tsc --noEmit`
   - `corepack pnpm -C apps/web lint`
   - `corepack pnpm -C apps/web exec vitest run`（全量）
   记录退出码与 vitest 通过数（基线 **2037 passed / 2 skipped**，本任务应至少 +6）。不在本地跑 e2e。
5. 提交 → push → `gh pr create` → 等 CI 五项（verify / db-test / e2e-test / sw-e2e / collab-e2e）全绿 → `gh pr merge --squash --delete-branch` → 本地切回 master 并 pull。不 force push、不直推 master。每步追加 PROGRESS.md。CI 若失败：看日志修复后再推（普通 push），同一失败修两次仍不行就写 HANDOFF.md 退出。gh/GitHub API 偶发 EOF 属网络抖动，间隔重试即可。
6. **合并后不要再开只改 PROGRESS.md 的文档 PR**：合并后的最终状态写进本地 PROGRESS.md 即可（保持未提交），然后**退出进程**。

## 完成定义
- PR 已 squash 合并进 master，本地 master 已同步，进程已退出。
- 复盘详情页标签加载失败显示错误 + 重试，不再伪装成没有标签；加载失败时保存不会删除已有标签；标签 delete/insert 失败有 toast。
- 新增纯函数 + 单测；未改勿做清单里的文件。
- tsc / lint / vitest 全绿；CI 五项全绿。

## 额度/限流
若额度剩约 3% 或遇限流/配额报错：写 HANDOFF.md + PROMPT.md（含已完成步骤、未完成步骤、确切文件与命令）后退出，不要硬撑。
