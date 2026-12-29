# 任务：稍后读正文页「关联读书笔记」查询失败被伪装成「还没有笔记」（规划：五狗；执行：Kimi K3Max）

**执行 Agent：Kimi（`kimi-code/k3` + thinking.effort=max，即 K3Max）**。Codex 约到 2026-10-22 前不可用。难度：小补丁（一个纯函数 + library/[id] 接线 + 失败提示/重试；顺带堵住创建前二次查询的静默失败）。

仓库 `/Users/k/Documents/ZCode/Organize`，基线 master `faf154e`（#424 note-content-link-states-load-honesty 已由 Kimi K3Max 合并）。只做下面这件事，不要扩大范围。

## 背景
`docs/design/migration-plan.md` 测试矩阵「data & network」：失败可重试、不假装成功、状态配文字。笔记内链状态 `#424`、高亮引用态 `#423` 等已诚实化；**稍后读正文页查「本文是否已有关联读书笔记」仍静默失败**——失败时 `readingNoteId` 被写成 `null`，按钮文案变成「写读书笔记」，用户可能再建一篇，造成同文多笔记。

规划方核查（基线 `faf154e`）：

1. **属实（首屏 effect 吞 error）**。`apps/web/app/(main)/library/[id]/page.tsx` 约 861–877 行：`notes` 按 `reading_item_id` / `deleted_at` 查 `.maybeSingle().then(({ data }) => { if (active) setReadingNoteId(data?.id ?? null); })`——**完全不读 `error`**；查询失败与「真的没有笔记」一样落到 `null`。
2. **属实（假「写读书笔记」）**。同文件约 1487 行：`{readingNoteId ? "打开读书笔记" : "写读书笔记"}`。失败 → null → 文案怂恿新建。
3. **属实（创建前二次查询同样吞 error）**。同文件 `findExistingReadingNote`（约 738–748 行）只 `const { data } = await …; return data?.id ?? null;`——失败返回 `null`，`handleReadingNote` / `handleConvertToNote` 会以为没有已有笔记并继续 `insert`，**可能重复创建**。
4. **对照**：`apps/web/lib/reading/other-items-load.ts` / `highlight-references-load.ts` 的 `next*AfterLoad`（失败保留 previous + loadError）。本任务新建同构纯函数（标量 `string | null` 版即可）。
5. **合法态**：查询成功且无笔记 → `noteId: null`、按钮「写读书笔记」、可创建；成功且有笔记 → 「打开读书笔记」、点击直达。创建失败本身已有 toast，不在本任务范围。
6. **勿改**：高亮列表/引用态/下一篇推荐（#421–#423）、条目主加载、抓取/标记已读、转为笔记的内容拼装逻辑、RPC、globals.css、e2e；不新增依赖；不做组件渲染测试。

## 目标
1. **纯函数**（新建）：
   - `apps/web/lib/reading/reading-note-lookup-load.ts` + `reading-note-lookup-load.test.ts`：
     - 导出常量 `READING_NOTE_LOOKUP_LOAD_ERROR_MESSAGE = "读书笔记状态加载失败"`。
     - 导出 `nextReadingNoteIdAfterLookup(input: { previous: string | null } & ({ ok: true; noteId: string | null } | { ok: false; error?: { message?: string } | null })): { noteId: string | null; loadError: string | null }`：
       - ok → `{ noteId, loadError: null }`（成功 `null` 合法——真的没有关联笔记）。
       - 失败 → `{ noteId: previous, loadError: message?.trim() || READING_NOTE_LOOKUP_LOAD_ERROR_MESSAGE }`（**同值保留** previous）。
     - 可选再导出小 helper（如 `readingNoteLookupFailed(error, data)` 或直接在页面解构 `{ data, error }` 后调纯函数），避免页面里散落判断。
     - 单测 ≥5：成功有 id；成功无 id（null）并清错；失败保留 previous id（`toBe`）；从未成功的失败 → noteId null + error；失败时 previous 同值；可选：error.message 透传 / 空白回退。
2. **接线稍后读正文页**（仅 `library/[id]/page.tsx`）：
   - `readingNoteLookupLoadError: string | null`；`readingNoteLookupAttempt`（或等价）触发重试。
   - 首屏 effect：解构 `{ data, error }`，经纯函数裁决后再 `setReadingNoteId` / `setReadingNoteLookupLoadError`；**禁止**再写 `data?.id ?? null` 无视 error。
   - `findExistingReadingNote`：改为返回可区分成败的结果（推荐 `{ ok: true; noteId: string | null } | { ok: false; error?: … }`，或直接返回纯函数结果）。`handleReadingNote` / `handleConvertToNote`：若二次查询失败，**toast 错误并 return**，不要继续 insert；成功缺笔记才创建；成功有笔记则打开。
   - UI：当 `readingNoteLookupLoadError` 时，在「写/打开读书笔记」按钮旁（或替换按钮区）显示 `role="alert"` + 文案 + 「重试」；失败期间**不要**把按钮文案显示成若无其事的「写读书笔记」去怂恿新建（可 disabled「状态未知」或隐藏创建、只留重试）。样式用现有 Tailwind / Button，不改 `globals.css`。
3. **勿做**：不改高亮/引用/下一篇、不改创建笔记的 JSON 拼装、不改 `notes` 表 schema/RPC、不改其它页面的 notes 查询、e2e；不新增依赖；不做组件渲染测试（只测纯函数）。

## 执行步骤（按顺序）
1. `git checkout master && git pull origin master`（osxkeychain 挂起用 `git -c 'credential.helper=!gh auth git-credential' pull origin master`），确认 HEAD 为 `faf154e` 或更新；`git checkout -b fix/reading-note-lookup-load-honesty`。提交只 add 本任务业务文件与本目录 PROGRESS.md。
2. 核对背景 1–6，写入 PROGRESS.md。若已修好则说明并停止。
3. 新建纯函数 + 单测；改 `library/[id]/page.tsx`。
4. 本地验证（仓库根）：
   - `corepack pnpm -C apps/web exec tsc --noEmit`
   - `corepack pnpm -C apps/web lint`
   - `corepack pnpm -C apps/web exec vitest run`（全量）
   记录退出码与 vitest 通过数（基线 **2167 passed / 2 skipped**，本任务应至少 +5）。不跑 e2e。
5. 提交 → push → `gh pr create` → 等 CI 五项（verify / db-test / e2e-test / sw-e2e / collab-e2e）全绿 → `gh pr merge --squash --delete-branch` → 本地切 master 并 pull。不 force push、不直推 master。合并时 PROGRESS.md 卡住就 stash → 切 master → pop；远端分支没删就 `git push origin --delete <分支>`。
6. **合并后不要开只改 PROGRESS.md 的文档 PR**；最终状态写本地 PROGRESS.md 后**退出进程**。

## 完成定义
- PR 已 squash 合并进 master，本地 master 已同步，进程已退出。
- 关联读书笔记查询失败时不再伪装成「还没有笔记」；有提示 + 重试；失败保留上次成功 noteId；创建前二次查询失败则不 insert；成功行为不变。
- 纯函数 + ≥5 单测；未改勿做清单文件。
- tsc / lint / vitest 全绿；CI 五项全绿。

## 额度/限流
若额度剩约 3% 或遇限流/配额报错：写 HANDOFF.md + PROMPT.md（含已完成/未完成步骤、确切文件与命令）后退出，不要硬撑。
