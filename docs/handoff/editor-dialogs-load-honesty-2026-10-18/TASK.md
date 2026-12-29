# 任务：编辑器「移动到」与「区块评论」对话框加载失败被伪装成空态（规划：五狗；执行：Kimi K3Max）

**执行 Agent：Kimi（`kimi-code/k3` + thinking.effort=max，即 K3Max）**。Codex 约到 2026-10-22 前不可用。难度：小补丁（两个纯函数 + MoveDialog/CommentDialog 接线 + 失败提示 UI）。

仓库 `/Users/k/Documents/ZCode/Organize`，基线 master `cc7f506`（#419 command-palette-search-load-honesty 已由 Kimi K3Max 合并）。只做下面这件事，不要扩大范围。

## 背景
`docs/design/migration-plan.md` 测试矩阵「data & network」：失败可重试、不假装成功、状态配文字。⌘K 搜索 `#419`、任务仓库 `#417` 等已诚实化；**编辑器对话框里「移动到」笔记列表与「区块评论」线程列表仍把加载失败伪装成空态**。

规划方核查（基线 `cc7f506`，`apps/web/components/editor/editor-dialogs.tsx`）：

1. **属实（MoveDialog）**。约 65–140 行：`supabase.from("notes").select(...).eq("user_id"...).neq("id", noteId)...`；失败时 `setError(...)` 再 `finally setLoading(false)`，`notes` 仍是初始 `[]`。渲染同时有 `{error && <p...>}` **与** `{!loading && filtered.length === 0 && <div className="editor-dialog-empty">没有可移动到的笔记</div>}`——加载失败时也会显示「没有可移动到的笔记」，像真的没有可移动目标。**无重试按钮**（error 只是文案，不能重新拉列表）。
2. **属实（CommentDialog）**。约 142–210 行：`fetch(/api/notes/${noteId}/comments?blockId=...)`；失败进 catch `setError`，`finally loading=false`，`threads` 仍是 `[]`。渲染同样是 error 段落 **与** `{!loading && threads.length === 0 && <div...>还没有评论</div>}`——失败伪装成「还没有评论」。**无重试**（虽有 `reload` 回调，UI 不暴露失败重试）。
3. **无诚实区分**：没有 `loadError` 与「合法空」的互斥；失败时 empty 文案仍出现。
4. **合法空**：列表查询**成功**且真正无笔记/无评论时显示上述空态——产品语义，不要改。
5. **对照**：`apps/web/lib/search/command-palette-search-load.ts` 的 `nextCommandPaletteSearchAfterLoad`（失败保留上次快照 + loadError）。本任务按同一口径做两个小纯函数。

## 目标
1. **纯函数**（新建两个小文件，镜像近期 pattern；各配单测）：
   - `apps/web/lib/editor/move-notes-load.ts` + `move-notes-load.test.ts`：
     - 导出常量 `EDITOR_MOVE_NOTES_LOAD_ERROR_MESSAGE = "无法加载笔记"`。
     - 导出 `nextMoveNotesAfterLoad<T>(input: { previous: T[] } & ({ ok: true; notes: T[] } | { ok: false })): { notes: T[]; loadError: string | null }`：
       - ok → `{ notes, loadError: null }`（成功空列表合法）。
       - 失败 → `{ notes: previous, loadError: EDITOR_MOVE_NOTES_LOAD_ERROR_MESSAGE }`（**同引用保留** previous）。
     - 单测 ≥5：成功替换并清错；失败保留 previous（`toBe`）；从未成功的失败 → 空 notes + error；成功空 notes ok；失败时 previous 同引用。
   - `apps/web/lib/editor/block-comments-load.ts` + `block-comments-load.test.ts`：
     - 导出常量 `EDITOR_BLOCK_COMMENTS_LOAD_ERROR_MESSAGE = "评论加载失败"`。
     - 导出 `nextBlockCommentsAfterLoad<T>(input: { previous: T[] } & ({ ok: true; threads: T[] } | { ok: false })): { threads: T[]; loadError: string | null }`——语义同 move-notes（失败保留 previous 同引用；成功空合法）。
     - 单测 ≥5（覆盖同上）。
2. **接线 MoveDialog**（只改 `editor-dialogs.tsx` 内 MoveDialog）：
   - 用纯函数结果驱动 `notes` / `loadError`（可用现有 `error` 字符串承载 loadError，或单独 `loadError` state——任选其一，但失败空态必须互斥）；`lastSuccessRef` 保存上次成功 notes。
   - 加载失败：**不要**显示「没有可移动到的笔记」；显示 `role="alert"`（或沿用 `editor-dialog-error`）文案用常量 + 「重试」按钮重新跑笔记列表加载；失败保留上次成功 notes。
   - 真·成功空：仍显示「没有可移动到的笔记」。
   - **不要**改 `move`（POST move-block）、TipTap 删除/插入逻辑、搜索过滤以外的行为。
3. **接线 CommentDialog**（同文件）：
   - 同样：`loadError` / lastSuccessRef；失败不显示「还没有评论」；alert + 「重试」调 `reload()`；失败保留上次 threads；成功空仍显示「还没有评论」。
   - **不要**改 comment POST/PATCH/DELETE、`submit` / `mutate` / `editComment` 行为（reload 成功路径可继续用纯函数更新）。
4. **勿做**：不改 move-block API、评论 API 行为、Modal chrome、TipTap move 逻辑（列表加载以外）、同文件 AI/Suggest 等其它对话框、globals.css、e2e；不新增依赖；不做组件渲染测试（只测纯函数）。

## 执行步骤（按顺序）
1. `git checkout master && git pull origin master`（osxkeychain 挂起用 `git -c 'credential.helper=!gh auth git-credential' pull origin master`），确认 HEAD 为 `cc7f506` 或更新；`git checkout -b fix/editor-dialogs-load-honesty`。提交只 add 本任务业务文件与本目录 PROGRESS.md。
2. 核对背景 1–5，写入 PROGRESS.md。若已修好则说明并停止。
3. 新建两个纯函数 + 单测；改 `editor-dialogs.tsx` 接线与失败 UI。
4. 本地验证（仓库根）：
   - `corepack pnpm -C apps/web exec tsc --noEmit`
   - `corepack pnpm -C apps/web lint`
   - `corepack pnpm -C apps/web exec vitest run`（全量）
   记录退出码与 vitest 通过数（基线 **2133 passed / 2 skipped**，本任务应至少 +10）。不跑 e2e。
5. 提交 → push → `gh pr create` → 等 CI 五项（verify / db-test / e2e-test / sw-e2e / collab-e2e）全绿 → `gh pr merge --squash --delete-branch` → 本地切 master 并 pull。不 force push、不直推 master。合并时 PROGRESS.md 卡住就 stash → 切 master → pop；远端分支没删就 `git push origin --delete <分支>`。
6. **合并后不要开只改 PROGRESS.md 的文档 PR**；最终状态写本地 PROGRESS.md 后**退出进程**。

## 完成定义
- PR 已 squash 合并进 master，本地 master 已同步，进程已退出。
- MoveDialog / CommentDialog 加载失败时不再显示「没有可移动到的笔记」/「还没有评论」；有提示 + 重试；失败保留上次成功快照；成功空行为不变。
- 两个纯函数 + 各 ≥5 单测；未改勿做清单文件。
- tsc / lint / vitest 全绿；CI 五项全绿。

## 额度/限流
若额度剩约 3% 或遇限流/配额报错：写 HANDOFF.md + PROMPT.md（含已完成/未完成步骤、确切文件与命令）后退出，不要硬撑。
