# 任务：版本历史列表加载失败不假装「还没有历史版本」（规划：五狗；执行：ZCode）

仓库 /Users/k/Documents/ZCode/Organize，基线 master `8bdcdea`（#359 已合并）。只做下面这一件事，不要扩大范围。

## 背景
`migration-plan.md`「历史/冲突/评论」行；`page-specs.md`「笔记历史」：加载失败须可见。历史恢复保全草稿（#350）、评论切笔记隔离（#353）、列表侧诚实提示（#354–#359）已合。

现状：`apps/web/components/notes/note-history-panel.tsx` 的 `loadVersions` 在 `supabase.from("note_versions").select(...)` 有 `error` 时**静默**（`if (!error) setVersions(...)`，无 else），`loading` 变 false 后若 `versions` 仍是 `[]`，空态文案就是「还没有历史版本；编辑内容后会自动生成快照」——加载失败在撒谎。预览单条版本（`selectPreviewVersion`）已有 toast「加载版本失败」，本轮不必改。

## 目标
版本历史**列表加载失败**时：不表现为「还没有历史版本」；若此前已成功加载过则保留旧 `versions`；暴露 `loadError` + 可重试。不改 `note_versions` 表/RLS、不改命名版本 RPC、不改恢复 API、不改预览 diff、不改冲突对话框。

## 执行步骤（按顺序，一步做完再做下一步）
1. `git checkout master && git pull origin master`，确认 HEAD 为 `8bdcdea` 或更新；`git checkout -b fix/note-history-load-honesty`。
2. 读并核对真实路径，把「失败时 UI 是否撒谎」写进 `docs/handoff/note-history-load-honesty-2026-10-16/PROGRESS.md`：
   - `apps/web/components/notes/note-history-panel.tsx`（`loadVersions`：ok / error / 空态文案；`open`/`noteId` 切换时是否清错）
   - 父级接线只读：`apps/web/app/(main)/notes/[id]/page.tsx` 的 `NoteHistoryPanel`（本轮尽量只改 panel 内部，父级可不改 props）
3. 最小诚实修复（优先可测纯辅助，再接线；改动保持小）：
   a) 抽出纯函数（建议 `apps/web/lib/notes/note-history-load.ts`）：例如 `nextVersionsAfterLoad(previous, outcome)`——成功替换+清错；失败且有 previous → 保留 previous + failed；失败且无 previous → 空数组 + failed。可另加 `shouldShowHistoryEmpty(versions, loadError, loading)`：仅在无错且非 loading 且 versions 空时才是「还没有历史版本」；有 `loadError` 时用「版本历史加载失败」类文案。
   b) 改 `NoteHistoryPanel`：维护 `loadError` state + `lastSuccessRef`（或等价）；`loadVersions` 在 error / 抛错时走 (a)，**不要**在失败时无条件 `setVersions([])`；列表区有 `loadError` 时显示红色错误文案 +「重试」按钮（再调 `loadVersions`），**不要**显示「还没有历史版本」。无错误且 versions 空才显示原空态文案。加载中且空可继续显示「加载中…」。失败但保留有旧版本时仍展示旧列表 + 顶部/列表内错误条。
   c) `noteId` 变化或面板重新 `open` 时：清 `loadError` 并重新加载（避免串笔记错误）；不要把上一笔记的 versions 留在新笔记上（切 noteId 时应重置 versions / lastSuccess）。
   d) **勿做**：不改 `selectPreviewVersion` / `restorePreviewVersion` / `NoteHistoryPreview`；不改 `save_note_named_version` 成功路径以外的大改（命名保存失败已有 toast，可保留）；不改冲突对话框；不做跨 tab 并发新建；不改 #350–#359 已合行为。
4. 单测：给 (a) 纯函数写 vitest（至少：成功替换、失败保留旧 versions、从未成功过的失败标记 failed、空态判定不在有 loadError 时为真）。文件放 `apps/web/lib/notes/note-history-load.test.ts`。不要为大 mock 整页而测。
5. 本地验证并记录退出码：`corepack pnpm -C apps/web exec tsc --noEmit`、`corepack pnpm -C apps/web lint`、`corepack pnpm -C apps/web exec vitest run`。全部通过才继续。
6. 提交（如 `fix(notes): keep history panel honest when versions fail to load`），只 add 本次代码/测试文件（`docs/handoff/*` 保持未跟踪）；push 分支，`gh pr create`，正文写清问题、改法、测试。等 CI 全绿后 `gh pr merge --squash --delete-branch`，再 `git checkout master && git pull` 同步。CI 失败就看真实日志修；Docker Hub 限流等与改动无关的基础设施失败可重跑该 job；修不了就停下写交接。

## 禁止
不 force push、不直推 master、不改 3000/3200 端口上的服务、不动 .env、不写密钥、不改 DB schema/RLS、不改恢复/预览/冲突模块、不做待办/画布、不做跨 tab 并发新建。

## 额度与交接（必须遵守）
官方没有「额度降到 3%」的事件钩子，你要自己保证：
- 每完成上面一个步骤，就把进度追加写到 `docs/handoff/note-history-load-honesty-2026-10-16/PROGRESS.md`（做了什么、当前分支/提交、下一步）。这样随时断掉下一个 Agent 都能接。
- 若你能查到自己的额度，剩余 ≤5% 时开始准备交接，≤3% 时立即停新工作。
- 一旦遇到额度/限流/配额类报错，立刻停止编码，写 `docs/handoff/note-history-load-honesty-2026-10-16/HANDOFF.md`（目标、分支、HEAD、已完成、未完成、验证结果、下一步）和可直接粘贴的 `PROMPT.md`，然后退出。

## 结束汇报（中文）
做了什么、分支/提交/PR 链接、各验证命令结果、是否合并、剩余事项。
