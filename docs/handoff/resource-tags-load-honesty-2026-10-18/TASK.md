# 任务：笔记/阅读资源标签加载失败时伪装成「没有标签」（规划：五狗；执行：Kimi K3Max）

**执行 Agent：Kimi（`kimi-code/k3` + thinking.effort=max，即 K3Max）**。Codex 约到 2026-10-22 前不可用。难度：小补丁（一个纯函数 + hook + 两处轻量 UI）。

仓库 `/Users/k/Documents/ZCode/Organize`，基线 master `483da5e`（#413 memo-conversions-load-honesty 已合并）。只做下面这件事，不要扩大范围。

## 背景
`docs/design/migration-plan.md` 测试矩阵「data & network」：失败可重试、不假装成功、状态配文字。`useAllTags` 已用 `lib/tags/all-tags-load.ts` 修好全量标签列表；同文件里的 `useResourceTags`（笔记页 / 阅读页「本资源已打的标签」）还没修。

规划方核查（基线 `483da5e`，`apps/web/components/tags/use-tags.ts` 约 132–176 行 `useResourceTags.refresh`）：

1. **属实（真实后端）**。`fetch(\`${base}/${resourceId}/tags\`)` 仅在 `res.ok` 时 `setTags`；**非 ok 时静默跳过**，不置错、不保留语义说明。首次加载失败时 `tags` 初值 `[]` → 页面标签行空白，看起来像「这篇还没有标签」。
2. **属实（catch）**。`catch { // 静默 }` 同样不置错、不清空也不提示。
3. **属实（mock 路径）**。`note_tags` / `item_tags` 与 `tags` 两次查询只解构 `{ data }`，失败时 `links`/`tagRows` 为 null → `(links || [])` / `(tagRows || [])` 变成空 → `setTags([])`，把已有标签伪装成没有。
4. 返回值只有 `{ tags, loading, refresh, addTag, removeTag }`，**没有 `loadError`**；笔记页 `notes/[id]/page.tsx` 与阅读页 `library/[id]/page.tsx` 的标签行（TagBadge + TagSelector）也不显示失败态。

对照：同文件 `useAllTags` 已用 `nextAllTagsAfterLoad` + `lastSuccessRef` + `loadError`，本任务按同一口径修 `useResourceTags`。

## 目标
1. **纯函数**（新建 `apps/web/lib/tags/resource-tags-load.ts` + `resource-tags-load.test.ts`；可对照 `all-tags-load.ts`，**不要改** `all-tags-load.ts` / 其测试）：
   - 导出常量 `RESOURCE_TAGS_LOAD_ERROR_HINT = "标签读取失败，显示可能不准确"`（UI 提示用）。
   - 导出类型 `ResourceTagsLoadOutcome = { ok: true; tags: Tag[] } | { ok: false; error: string }`（`Tag` 从 `@organize/shared` 引入）。
   - 导出 `nextResourceTagsAfterLoad(previous: Tag[], outcome: ResourceTagsLoadOutcome): { tags: Tag[]; loadError: string | null }`：
     - ok → `{ tags: outcome.tags, loadError: null }`
     - 失败 → `{ tags: previous, loadError: outcome.error }`（**保留上次成功列表**；从未成功则为 `[]` + 错误）。
   - 单测至少 5 个：成功替换并清错；失败保留 previous；从未成功的失败 → 空列表 + error；previous 同引用在失败时返回（`toBe(previous)`）；成功时空列表 ok 且 loadError null。
2. **Hook**（仅改 `apps/web/components/tags/use-tags.ts` 的 `useResourceTags`；**不要改** `useAllTags` / `addTag` / `removeTag` 的核心乐观逻辑，除非为配合 `lastSuccessRef` 在成功 add/remove 后同步 ref）：
   - 新增 `loadError: string | null` state；`lastSuccessRef = useRef<Tag[]>([])`。
   - `refresh`：
     - `!resourceId` → `setTags([])`、`setLoadError(null)`、`lastSuccessRef.current = []`，return。
     - **真实后端**：`res.ok` → `applyOutcome({ ok: true, tags })`；否则 `applyOutcome({ ok: false, error: \`标签读取失败（HTTP ${res.status}）\` })`。
     - **mock**：两次查询都解构 `{ data, error }`；任一 `error` → `applyOutcome({ ok: false, error: ... })` 且**不要**用空数组覆盖；都成功再 `applyOutcome({ ok: true, tags })`（无 link 时成功空列表合法）。
     - `catch` → `applyOutcome({ ok: false, error: ... })`，禁止静默。
   - `applyOutcome` 调用 `nextResourceTagsAfterLoad`，成功时更新 `lastSuccessRef`；返回 `{ tags, loading, loadError, refresh, addTag, removeTag }`。
   - 成功的 `addTag` / `removeTag` 本地改 tags 后，把 `lastSuccessRef.current` 同步成最新成功列表（避免随后 refresh 失败时回滚到过期快照）。失败回滚逻辑保持原样。
3. **轻量 UI**（仅两处标签行，不加 toast、不改 TagSelector 组件本身）：
   - `apps/web/app/(main)/notes/[id]/page.tsx`：解构 `loadError: noteTagsLoadError` + `refresh: refreshNoteTags`；在 `note-meta-row`（标签徽标行）下方或同行末尾，当 `noteTagsLoadError` 时显示一行 `text-xs text-destructive`（或 muted）文案用常量 `RESOURCE_TAGS_LOAD_ERROR_HINT`，旁一个「重试」按钮调 `refreshNoteTags()`。
   - `apps/web/app/(main)/library/[id]/page.tsx`：对 `itemTags` 同样处理（`itemTagsLoadError` + `refreshItemTags`），插在阅读页标签选择器附近。
4. **勿做**：不改 `useAllTags`、`all-tags-load*`、TagSelector/TagBadge、`/api/notes/*/tags`、`/api/reading-items/*/tags`、e2e、globals.css；不新增依赖；不做组件渲染测试（只测纯函数）；不扩到任务/复盘标签；不改 sidebar 的 `useHasSharedNotes` / `useHasTeamWorkspaces`。

## 执行步骤（按顺序）
1. `git checkout master && git pull origin master`（osxkeychain 挂起用 `git -c 'credential.helper=!gh auth git-credential' pull origin master`），确认 HEAD 为 `483da5e` 或更新；`git checkout -b fix/resource-tags-load-honesty`。提交只 add 本任务业务文件与本目录 PROGRESS.md。
2. 核对背景 1–4，写入 PROGRESS.md。若已修好则说明并停止。
3. 新建纯函数 + 单测；改 `use-tags.ts`；再改两页轻量 UI。若已有 mock 测试因解构 `error` 受影响：`error` 为 undefined 视同无错。
4. 本地验证（仓库根）：
   - `corepack pnpm -C apps/web exec tsc --noEmit`
   - `corepack pnpm -C apps/web lint`
   - `corepack pnpm -C apps/web exec vitest run`（全量）
   记录退出码与 vitest 通过数（基线 **2105 passed / 2 skipped**，本任务应至少 +5）。不跑 e2e。
5. 提交 → push → `gh pr create` → 等 CI 五项（verify / db-test / e2e-test / sw-e2e / collab-e2e）全绿 → `gh pr merge --squash --delete-branch` → 本地切 master 并 pull。不 force push、不直推 master。合并时 PROGRESS.md 卡住就 stash → 切 master → pop；远端分支没删就 `git push origin --delete <分支>`。
6. **合并后不要开只改 PROGRESS.md 的文档 PR**；最终状态写本地 PROGRESS.md 后**退出进程**。

## 完成定义
- PR 已 squash 合并进 master，本地 master 已同步，进程已退出。
- 资源标签加载失败时不再把「有标签」伪装成空白；显示提示 + 重试；成功行为不变。
- 纯函数 + ≥5 单测；未改勿做清单文件。
- tsc / lint / vitest 全绿；CI 五项全绿。

## 额度/限流
若额度剩约 3% 或遇限流/配额报错：写 HANDOFF.md + PROMPT.md（含已完成/未完成步骤、确切文件与命令）后退出，不要硬撑。
