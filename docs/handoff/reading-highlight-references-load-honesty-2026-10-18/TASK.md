# 任务：稍后读正文页高亮「引用状态」加载失败卡住「检查中」（规划：五狗；执行：Kimi K3Max）

**执行 Agent：Kimi（`kimi-code/k3` + thinking.effort=max，即 K3Max）**。Codex 约到 2026-10-22 前不可用。难度：小补丁（一个纯函数 + library 正文页接线 + HighlightsPanel 引用态失败 UI）。

仓库 `/Users/k/Documents/ZCode/Organize`，基线 master `477b898`（#422 reading-next-rec-load-honesty 已由 Kimi K3Max 合并）。只做下面这件事，不要扩大范围。

## 背景
`docs/design/migration-plan.md` 测试矩阵「data & network」：失败可重试、不假装成功、状态配文字。高亮列表 `#421`、下一篇推荐 `#422` 已诚实化；**`loadHighlightReferences`（RPC `get_highlight_reference_states`）仍静默失败**——#421/#422 明确 defer。已转为笔记/任务的高亮在引用态缺失时会一直显示「检查中」，用户无法区分「还在查」与「查失败」。

规划方核查（基线 `477b898`）：

1. **属实（静默 return）**。`apps/web/app/(main)/library/[id]/page.tsx` 约 189–204 行 `loadHighlightReferences`：`const { data, error } = await supabase.rpc("get_highlight_reference_states", …)` 后 **`if (error || !data) return;`**——不设 loadError、不重试入口；切篇 effect 已把 `highlightReferences` 清成 `{}`，失败后保持空 map。
2. **属实（假「检查中」）**。`apps/web/components/reading/highlights-panel.tsx` 约 80–117 行：高亮已有 `note_id`/`task_id` 但 `references[id]` 无对应 state 时，落到 **「检查中」**（非 deleted/missing）。RPC 失败时 map 为空 → 所有已转换高亮永久「检查中」，无错误文案、无重试。
3. **调用点**：高亮加载成功后（约 338 行）与转换成功后（约 964 行）会调 `loadHighlightReferences`——本任务保留这两处调用，只让失败诚实。
4. **合法态**：查询**成功**且某引用为 active/deleted/missing 时现有按钮/文案不变；尚未转换（无 note_id/task_id）仍显示「转为笔记/任务」。
5. **对照**：`apps/web/lib/reading/highlights-load.ts` / `other-items-load.ts` 的 `next*AfterLoad`；本任务新建同构纯函数（map/Record 版）。不改高亮列表加载本身（#421）、不改下一篇推荐（#422）。

## 目标
1. **纯函数**（新建）：
   - `apps/web/lib/reading/highlight-references-load.ts` + `highlight-references-load.test.ts`：
     - 导出常量 `READING_HIGHLIGHT_REFERENCES_LOAD_ERROR_MESSAGE = "高亮引用状态加载失败"`。
     - 导出 `nextHighlightReferencesAfterLoad<T>(input: { previous: Record<string, T> } & ({ ok: true; references: Record<string, T> } | { ok: false; error?: { message?: string } | null })): { references: Record<string, T>; loadError: string | null }`：
       - ok → `{ references, loadError: null }`（成功空 map 合法）。
       - 失败 → `{ references: previous, loadError: message?.trim() || READING_HIGHLIGHT_REFERENCES_LOAD_ERROR_MESSAGE }`（**同引用保留** previous）。
     - 单测 ≥5：成功替换并清错；失败保留 previous（`toBe`）；从未成功的失败 → 空 map + error；成功空 map；失败时 previous 同引用；可选：error.message 透传 / 空白回退。
2. **接线正文页**（`library/[id]/page.tsx`）：
   - `highlightReferencesLoadError: string | null`；切 `itemId` 时与 `highlightReferences` 一并清空（已有清 `{}` 处加清 error）。
   - `loadHighlightReferences`：用纯函数裁决；失败保留本篇 previous；成功同步 map 并清错；提供重试（可 `highlightReferencesLoadAttempt` state，或复用现有调用路径 + 清错后重拉）。
   - 把 `highlightReferencesLoadError` + `onRetryReferences`（或合并进现有 onRetry 仅当 refs 错——**推荐单独 retry**，避免误重拉整表高亮）传给 `HighlightsPanel`。
3. **HighlightsPanel**（薄改）：
   - 新增可选 props：`referencesLoadError?: string | null`、`onRetryReferences?: () => void`。
   - 面板顶部或列表上方：`referencesLoadError` 时 `role="alert"` + 文案 + 「重试」（调 `onRetryReferences`）；**不要**挡掉高亮列表本身（列表错仍用现有 `loadError`）。
   - `renderReferenceAction`：当已有 `note_id`/`task_id` 且无 state，若 `referencesLoadError` 则显示简短失败提示（如「引用状态未知」）或依赖顶部 alert，**不要**再无限「检查中」；无 `referencesLoadError` 时保持「检查中」（加载中）。
4. **勿做**：不改 `loadHighlights` / `highlights-load.ts`、下一篇推荐 / `other-items-load`、转换 RPC `convert_highlight_reference` 业务语义、高亮创建/删除、mark 注入、条目主加载、globals.css、e2e；不新增依赖；不做组件渲染测试（只测纯函数）。

## 执行步骤（按顺序）
1. `git checkout master && git pull origin master`（osxkeychain 挂起用 `git -c 'credential.helper=!gh auth git-credential' pull origin master`），确认 HEAD 为 `477b898` 或更新；`git checkout -b fix/reading-highlight-references-load-honesty`。提交只 add 本任务业务文件与本目录 PROGRESS.md。
2. 核对背景 1–5，写入 PROGRESS.md。若已修好则说明并停止。
3. 新建纯函数 + 单测；改 `library/[id]/page.tsx` 与 `highlights-panel.tsx`。
4. 本地验证（仓库根）：
   - `corepack pnpm -C apps/web exec tsc --noEmit`
   - `corepack pnpm -C apps/web lint`
   - `corepack pnpm -C apps/web exec vitest run`（全量）
   记录退出码与 vitest 通过数（基线 **2155 passed / 2 skipped**，本任务应至少 +5）。不跑 e2e。
5. 提交 → push → `gh pr create` → 等 CI 五项（verify / db-test / e2e-test / sw-e2e / collab-e2e）全绿 → `gh pr merge --squash --delete-branch` → 本地切 master 并 pull。不 force push、不直推 master。合并时 PROGRESS.md 卡住就 stash → 切 master → pop；远端分支没删就 `git push origin --delete <分支>`。
6. **合并后不要开只改 PROGRESS.md 的文档 PR**；最终状态写本地 PROGRESS.md 后**退出进程**。

## 完成定义
- PR 已 squash 合并进 master，本地 master 已同步，进程已退出。
- 引用状态 RPC 失败时不再让已转换高亮永久「检查中」；有提示 + 重试；失败保留本篇上次成功 map；成功行为不变；切篇清空 refs 与 error。
- 纯函数 + ≥5 单测；未改勿做清单文件。
- tsc / lint / vitest 全绿；CI 五项全绿。

## 额度/限流
若额度剩约 3% 或遇限流/配额报错：写 HANDOFF.md + PROMPT.md（含已完成/未完成步骤、确切文件与命令）后退出，不要硬撑。
