# 任务：反链面板加载失败不假装「没有反链」（规划：五狗；执行：ZCode）

仓库 /Users/k/Documents/ZCode/Organize，基线 master `7466de1`（#360 已合并）。只做下面这一件事，不要扩大范围。

## 背景
`migration-plan.md`「笔记编辑/状态」行；笔记页底部 `Backlinks` 面板。历史列表诚实（#360）、标签筛选诚实（#359）、分组/自动归组/拖组/收藏（#354–#358）、评论切笔记隔离（#353）已合。

现状：`apps/web/components/notes/backlinks.tsx` 的 `loadData` 对 `fetchAllNoteBacklinks(...)` 使用 `.catch(() => null)`——反链 RPC（含 v2→v1 回退后仍失败）被**静默**吞掉。`backlinkResult` 为 null 时既不 `setBacklinkNotes`、也不置错；若其它区块也空，结尾的 early return：
`if (!loading && !hasReading && !hasUnavailableReading && !hasBacklinks && linkedTasks.length === 0) return null;`
会让整块面板消失——**加载失败被谎报为「本笔记没有任何反链/关联」**。关联阅读 / 高亮任务的 `if (!error)` 路径同样是静默跳过，本轮**只修反链列表**这一条主路径（`fetchAllNoteBacklinks`），阅读/RPC 高亮可留到后续。

## 目标
反链**列表加载失败**时：不表现为「没有反链」（不得因失败而 `return null` 藏掉面板）；若此前已成功加载过则保留旧 `backlinkNotes`；暴露 `loadError` + 可重试。不改 `get_note_backlinks` / `get_note_backlinks_v2` RPC、不改 v2→v1 回退策略本身、不改关联阅读 / 高亮任务展示逻辑（除为显示错误条所必需的最小布局）、不改 DB schema/RLS。

## 执行步骤（按顺序，一步做完再做下一步）
1. `git checkout master && git pull origin master`，确认 HEAD 为 `7466de1` 或更新；`git checkout -b fix/note-backlinks-load-honesty`。
2. 读并核对真实路径，把「失败时 UI 是否撒谎」写进 `docs/handoff/note-backlinks-load-honesty-2026-10-16/PROGRESS.md`：
   - `apps/web/components/notes/backlinks.tsx`（`loadData` 里 `fetchAllNoteBacklinks(...).catch(() => null)`；`backlinkResult` 为 null 时的分支；early `return null` 条件）
   - `apps/web/lib/notes/backlinks.ts`（`fetchAllNoteBacklinks` 已会 throw；helper 本轮可不动，或只抽 UI 侧纯函数）
3. 最小诚实修复（优先可测纯辅助，再接线；改动保持小）：
   a) 抽出纯函数（建议 `apps/web/lib/notes/backlinks-load.ts`）：例如 `nextBacklinksAfterLoad(previous, outcome)`——成功替换+清错；失败且有 previous → 保留 previous（同引用）+ failed；失败且无 previous → 空数组 + failed。可另加 `shouldHideBacklinksPanel({ loading, loadError, hasReading, hasUnavailableReading, hasBacklinks, hasLinkedTasks })`：有 `loadError` 时**不得**隐藏面板；仅在无错、非 loading、且四类内容皆空时才隐藏（保持「真没有内容就不占位」的现行为）。文案常量如 `BACKLINKS_LOAD_ERROR_MESSAGE = "反向链接加载失败"`。
   b) 改 `Backlinks`：去掉 `.catch(() => null)`，改为 try/catch 或把 promise 结果交给 (a)；维护 `loadError` state + `lastSuccessRef`（或等价）；失败时**不要**无条件 `setBacklinkNotes([])`。有 `loadError` 时：面板必须渲染（哪怕只有错误条），显示红色错误文案（`role="alert"`）+「重试」按钮（再调 `loadData`）；失败但保留有旧反链时仍展示旧列表 + 注明「下方为上次成功加载的反向链接」。
   c) `noteId`（及必要时 `readingItemId`）变化时：清 `loadError` 并重置 / 重载，避免串笔记。
   d) **勿做**：不改 `fetchAllNoteBacklinks` 的 v2→v1 回退；不改关联阅读失效文案；不改高亮任务展示；不改 `note_versions` / 历史面板 / 分组 / 标签；不做跨 tab 并发新建；不改 #350–#360 已合行为。
4. 单测：给 (a) 纯函数写 vitest（至少：成功替换、失败保留旧 backlinks 同引用、从未成功过的失败标记 failed、有 loadError 时 `shouldHideBacklinksPanel` 为假、真全空无错时为真）。文件放 `apps/web/lib/notes/backlinks-load.test.ts`。不要为大 mock 整页而测。既有 `backlinks.test.ts`（RPC helper）不要无故改坏。
5. 本地验证并记录退出码：`corepack pnpm -C apps/web exec tsc --noEmit`、`corepack pnpm -C apps/web lint`、`corepack pnpm -C apps/web exec vitest run`。全部通过才继续。
6. 提交（如 `fix(notes): keep backlinks panel honest when load fails`），只 add 本次代码/测试文件（`docs/handoff/*` 保持未跟踪）；push 分支，`gh pr create`，正文写清问题、改法、测试。等 CI 全绿后 `gh pr merge --squash --delete-branch`，再 `git checkout master && git pull` 同步。CI 失败就看真实日志修；Docker Hub 限流等与改动无关的基础设施失败可重跑该 job；修不了就停下写交接。

## 禁止
不 force push、不直推 master、不改 3000/3200 端口上的服务、不动 .env、不写密钥、不改 DB schema/RLS、不改反链 RPC SQL、不做待办/画布、不做跨 tab 并发新建。

## 额度与交接（必须遵守）
官方没有「额度降到 3%」的事件钩子，你要自己保证：
- 每完成上面一个步骤，就把进度追加写到 `docs/handoff/note-backlinks-load-honesty-2026-10-16/PROGRESS.md`（做了什么、当前分支/提交、下一步）。这样随时断掉下一个 Agent 都能接。
- 若你能查到自己的额度，剩余 ≤5% 时开始准备交接，≤3% 时立即停新工作。
- 一旦遇到额度/限流/配额类报错，立刻停止编码，写 `docs/handoff/note-backlinks-load-honesty-2026-10-16/HANDOFF.md`（目标、分支、HEAD、已完成、未完成、验证结果、下一步）和可直接粘贴的 `PROMPT.md`，然后退出。

## 结束汇报（中文）
做了什么、分支/提交/PR 链接、各验证命令结果、是否合并、剩余事项。
