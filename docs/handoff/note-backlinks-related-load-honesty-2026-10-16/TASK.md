# 任务：反链面板里「关联阅读 / 高亮关联任务」加载失败不谎报（规划：五狗；执行：ZCode）

仓库 /Users/k/Documents/ZCode/Organize，基线 master `44951c7`（#361 已合并）。只做下面这一件事，不要扩大范围。

## 背景
`migration-plan.md`「笔记编辑/状态」行；笔记页底部 `Backlinks` 面板。#361 已修好**反向链接列表**的加载失败诚实（`loadError` + 重试 + 保留旧列表，见 `apps/web/lib/notes/backlinks-load.ts`）。#361 明确把「关联阅读与高亮任务区块自身的静默失败」留到后续——就是本任务。

现状（`apps/web/components/notes/backlinks.tsx` 的 `loadData`，请先核对）：
- `reading_items ... .single()` 出错时 `readingItem` 保持 null → `hasUnavailableReading` 为真 → 显示「来源阅读引用已失效」。**网络/服务端错误被谎报成「引用已失效」**。注意：`.single()` 在 0 行时也会返回 error（PostgREST code `PGRST116`），那种情况才是真的「不可用/已失效」，要区分。
- `get_highlight_reference_states` RPC 出错时静默跳过：首次失败「高亮关联任务」区块直接不出现（谎报为没有关联任务）；重试时可能沿用旧数据却无任何提示。
- `get_linked_content_states` 的结果用 `setHighlightReferences((current) => [新项, ...current])` **前插**；若同次 `referenceResult` 失败（未整体替换），重试/重载会让 `note-reading:${noteId}` 项**重复堆积**。
- 切换 `noteId` 的重置 effect 只清了反链列表，**没清 `readingItem` / `highlightReferences`**，可能把上一篇笔记的关联阅读/任务带到新笔记。

## 目标
关联阅读、高亮关联任务两块加载失败时：不表现为「已失效」或「没有关联任务」；暴露独立的错误提示 + 可重试（可复用现有「重试」按钮/`retryCount`）；真·0 行（`PGRST116`）仍显示原有「已失效 / 已移入垃圾箱」文案；不重复堆积；切笔记不串数据。不改任何 RPC SQL、不改 DB schema/RLS、不改 #361 的反链列表逻辑与文案。

## 执行步骤（按顺序，一步做完再做下一步）
1. `git checkout master && git pull origin master`，确认 HEAD 为 `44951c7` 或更新；`git checkout -b fix/note-backlinks-related-load-honesty`。
2. 读并核对真实路径，把上面 4 点「是否属实」逐条写进 `docs/handoff/note-backlinks-related-load-honesty-2026-10-16/PROGRESS.md`：
   - `apps/web/components/notes/backlinks.tsx`（`loadData` 里 readingResult / referenceResult / readingStateResult 三个分支；`hasUnavailableReading`；noteId 重置 effect）
   - `apps/web/lib/notes/backlinks-load.ts`（#361 的纯函数，本轮只可**新增**导出，不改已有函数行为）
3. 最小诚实修复（先纯函数，再接线；改动保持小）：
   a) 新建纯函数文件 `apps/web/lib/notes/backlinks-related-load.ts`，例如：
      - `classifyReadingResult({ readingItemId, data, error })` → `{ kind: "none" }`（没有 readingItemId）| `{ kind: "ok", item }` | `{ kind: "missing" }`（error.code === "PGRST116" 或 data 为 null 且无 error）| `{ kind: "failed" }`（其它 error）。
      - `mergeHighlightReferences({ previous, referenceResult, readingState, noteId, readingItemId })` → `{ rows, failed }`：referenceResult 成功则以它为基础；失败则以 previous 为基础但**先去掉**旧的 `note-reading:${noteId}` 项；再按原条件前插 readingState 项（同 highlight_id 只保留一份）。readingStateResult 自身失败也计入 failed。
      - 文案常量如 `RELATED_LOAD_ERROR_MESSAGE = "关联阅读 / 高亮任务加载失败"`。
   b) 改 `Backlinks`：新增 `relatedLoadError` state（与反链的 `loadError` 分开）；reading 为 `failed` 时**不要**把 readingItem 置空后走「已失效」文案——保留上次成功的 readingItem（如有），并让 `hasUnavailableReading` 只在 `missing` 时为真；highlight 用 (a) 合并，杜绝重复；任一失败 → 设置 `relatedLoadError`，显示 `role="alert"` 红色提示 + 「重试」按钮（递增同一个 `retryCount` 即可）。`shouldHideBacklinksPanel` 需在 `relatedLoadError` 非空时也不隐藏面板（可给它加一个可选字段 `relatedLoadError`，默认 null，保证旧调用和旧测试不变）。
   c) noteId（及 readingItemId）变化的重置 effect：同时清 `readingItem`、`highlightReferences`、`relatedLoadError`。
   d) **勿做**：不改 `fetchAllNoteBacklinks` / v2→v1 回退；不改 #361 反链错误条文案与行为；不改 RPC/SQL；不改历史面板/分组/标签/评论；不做待办/画布；不做跨 tab 并发新建。
4. 单测：`apps/web/lib/notes/backlinks-related-load.test.ts`，至少覆盖：reading 四种分类（none/ok/missing(PGRST116)/failed）；highlight 成功替换；失败保留 previous 且不重复 `note-reading:` 项（连续合并两次结果长度不变）；readingState 失败 → failed；`shouldHideBacklinksPanel` 在 `relatedLoadError` 非空时为假、未传该字段时行为与原来一致。既有 `backlinks-load.test.ts` / `backlinks.test.ts` 不得改坏。
5. 本地验证并记录退出码：`corepack pnpm -C apps/web exec tsc --noEmit`、`corepack pnpm -C apps/web lint`、`corepack pnpm -C apps/web exec vitest run`。全部通过才继续。
6. 提交（如 `fix(notes): keep related reading and task links honest when they fail to load`），只 add 本次代码/测试文件（`docs/handoff/*` 保持未跟踪）；push 分支，`gh pr create`，正文写清问题、改法、测试。等 CI 全绿后 `gh pr merge --squash --delete-branch`，再 `git checkout master && git pull` 同步。CI 失败就看真实日志修；Docker Hub 限流等与改动无关的基础设施失败可重跑该 job；修不了就停下写交接。

## 禁止
不 force push、不直推 master、不改 3000/3200 端口上的服务、不动 .env、不写密钥、不改 DB schema/RLS、不改任何 RPC SQL、不做待办/画布、不做跨 tab 并发新建。

## 额度与交接（必须遵守）
官方没有「额度降到 3%」的事件钩子，你要自己保证：
- 每完成上面一个步骤，就把进度追加写到 `docs/handoff/note-backlinks-related-load-honesty-2026-10-16/PROGRESS.md`（做了什么、当前分支/提交、下一步）。这样随时断掉下一个 Agent 都能接。
- 若你能查到自己的额度，剩余 ≤5% 时开始准备交接，≤3% 时立即停新工作。
- 一旦遇到额度/限流/配额类报错，立刻停止编码，写 `docs/handoff/note-backlinks-related-load-honesty-2026-10-16/HANDOFF.md`（目标、分支、HEAD、已完成、未完成、验证结果、下一步）和可直接粘贴的 `PROMPT.md`，然后退出。

## 结束汇报（中文）
做了什么、分支/提交/PR 链接、各验证命令结果、是否合并、剩余事项。
