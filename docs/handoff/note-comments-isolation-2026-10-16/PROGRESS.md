# 笔记页面评论切笔记隔离 — 进度

任务：切笔记时评论不串稿；慢请求不作废后写回；加载失败可重试。

## 状态

- 基线：master `821f49b`（#352 已合并）
- 分支：`fix/note-page-comments-isolation`（步骤 1 已完成，HEAD=821f49b）
- 规划：五狗；执行：ZCode

## 步骤 2：组件与挂载点结论（已读完全文）

`apps/web/components/notes/note-page-comments.tsx`（241 行）现状：

- `loadThreads`（useCallback，deps=[noteId, onCountChange, supabase]）两条查询（threads → comments）后
  `setThreads(next)` 并 `onCountChange?.(未解决数)`，**无任何代数/序号守卫**。切 A→B 时 A 的晚到响应
  会覆盖 B 的列表并把 A 的计数写给父组件（`notes/[id]/page.tsx:1703` 的 `setPageCommentCount`）。
- `useEffect([loadThreads])` 只做 `setLoading(true)` + catch 里 `setError("评论加载失败")` + finally
  `setLoading(false)`；**noteId 变化时不清 `text`/`replyTo`/`error`**，上一篇草稿与「正在回复」带到下一篇。
- 加载失败只有红字 `error`，无重试入口（笔记列表 #348 / note-save-status 均有可重试模式，Button outline + 重试文案）。
- `submit`：`insert note_id: noteId` 用的是闭包快照（发起时的 noteId，语义正确）；但成功后无条件
  `setText("")`/`setReplyTo(null)`/`await loadThreads()`——若 await 期间已切笔记，会把旧笔记的刷新
  写进新视图（loadThreads 闭包是旧 noteId 的）。
- `toggleResolved`/`deleteThread`：`.eq("note_id", noteId)` 限定行，但失败 `setError` 与成功后
  `loadThreads()` 同样无条件写 UI。
- 挂载点：`app/(main)/notes/[id]/page.tsx:1700-1705`，`{commentsOpen && <NotePageComments noteId onCountChange>}`
  ——noteId 变化时组件**不重挂载**（同一实例换 prop），所以必须在组件内处理切换。

### 修复设计（步骤 3 计划）

- 新增纯逻辑 `note-page-comments-state.ts`：`CommentLoadToken {noteId, seq}`、
  `shouldApplyCommentResult(token, currentNoteId, currentSeq)`、草稿重置
  `nextDraftOnNoteSwitch(prev, next, draft)`；组件用 `noteIdRef`+`loadSeqRef` 接线。
- `loadThreads` 内部每次调用自增 seq 并快照发起时 noteId；`setThreads`/`setError`/`setLoading(false)`/
  `onCountChange` 仅在 `shouldApplyCommentResult` 通过时执行；错误改在 loadThreads 内按需 set（不再由 effect catch set）。
- noteId 变化 effect：清 text/replyTo/error、threads 置空、loading=true、onCountChange(0)，再发起加载。
- `submit`/`toggleResolved`/`deleteThread`：await 后用 `noteIdRef.current === 发起时快照` 守卫所有 setState
  与 loadThreads()；insert 的 note_id 用发起时快照（保持现状语义）。submitting 的 finally 恢复不守卫（避免新笔记输入被锁死）。
- 加载失败（区分 loadError）：显示「评论加载失败」+ 重试按钮（Button outline，调用同一 loadThreads）。

### 下一步

步骤 3：实现纯逻辑模块 + 组件改动。

## 步骤 3–5：实现、单测与本地验证（已完成）

改动文件（均在 `apps/web/components/notes/`）：

- `note-page-comments-state.ts`（新增）：`CommentLoadToken {noteId, seq}`、
  `shouldApplyCommentResult(token, currentNoteId, currentSeq)`、`nextDraftOnNoteSwitch`。
- `note-page-comments.tsx`：
  - `noteIdRef`/`loadSeqRef`（均 effect 内更新）；`loadThreads` 每次调用自增 seq 并快照 noteId，
    `setThreads`/`onCountChange`/`setLoading(false)`/`setError` 全部过 `shouldApplyCommentResult` 守卫，
    错误改在 loadThreads 内按需 set（effect 不再 catch）。
  - noteId 变化 effect：`setDraft(prev => nextDraftOnNoteSwitch(...))` 清草稿/回复目标/旧错误，
    threads 置空、loading=true、onCountChange(0)（仅真实切换时，挂载时不重置计数）。
  - `submit`/`toggleResolved`/`deleteThread`：发起时取 token（noteId+seq 快照），await 后
    `isCurrent()` 不过则不写任何 UI；insert 的 `note_id` 用发起时快照（评论仍写进发起时的笔记）。
    `submitting` 的 finally 恢复不守卫（避免新笔记输入框被锁死）。
  - 加载失败：`loadFailed` 标记 + Button outline「重试」（调同一 `loadThreads({showLoading:true})`），
    成功后清错误。
  - `onCountChange` 走 ref（避免父组件回调身份变化触发重载循环）。
- `note-page-comments-state.test.ts`（新增）：纯函数 6 例（旧 generation 丢弃 / noteId 不匹配丢弃 /
  A→B→A 轮次丢弃 / 草稿重置）。
- `note-page-comments.test.tsx`（新增）：组件级 4 例（假 supabase + deferred 复现慢请求）——
  A 晚到不覆盖 B、切笔记清草稿与回复目标、失败重试、submit 绑定发起时笔记且切走不写回。

本地验证（2026-10-16，分支 fix/note-page-comments-isolation）：

- `corepack pnpm -C apps/web exec tsc --noEmit` → exit 0
- `corepack pnpm -C apps/web lint` → exit 0（No ESLint warnings or errors）
- `corepack pnpm -C apps/web exec vitest run` → exit 0（231 文件 1752 用例全过，2 skipped；
  stderr 的 window.focus 为 notifications 测试既有 jsdom 噪音）

### 下一步

步骤 6：提交代码/测试文件（docs/handoff/* 不入库），push，开 PR，等 CI。

## 步骤 6：提交与 PR（进行中）

- 提交：`2e4bbc7 fix(notes): isolate page comments when switching notes`（4 文件，docs/handoff/* 未入库）
- 分支已 push；PR：https://github.com/joyworkon/Organize/pull/353
- 等 CI（tsc + vitest）全绿后 `gh pr merge --squash --delete-branch`，再同步 master。

### 下一步

监控 PR #353 CI；失败看真实日志修，Docker Hub 限流类基础设施失败重跑该 job。

## 完成收尾（2026-10-16）

- PR #353 CI 五项全绿（verify 2m54s / db-test 1m41s / sw-e2e 4m4s / e2e-test 7m4s / collab-e2e 10m30s）。
- `gh pr merge --squash --delete-branch` 合并；master 现为 `2a7960c fix(notes): isolate page comments when switching notes (#353)`，
  本地 master 已同步，特性分支（本地+远程）已删除，工作区无未提交代码改动。
- 任务完成，无剩余事项。
