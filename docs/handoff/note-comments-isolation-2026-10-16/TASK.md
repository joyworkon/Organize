# 任务：笔记页面评论切笔记隔离异步结果（规划：五狗；执行：ZCode）

仓库 /Users/k/Documents/ZCode/Organize，基线 master `821f49b`（#352 已合并）。只做下面这一件事，不要扩大范围。

## 背景
`migration-plan.md`「历史/冲突/评论」行：评论锚点与权限不改，侧面与 sheet 只变承载。笔记编辑可靠性链（#349–#352）已合；页面评论组件 `apps/web/components/notes/note-page-comments.tsx` 仍有切笔记竞态：

1. `loadThreads` 无代数/序号守卫：快速从笔记 A 切到 B 时，A 的晚到响应会 `setThreads` 覆盖 B。
2. `noteId` 变化时未清空 `text` / `replyTo` / 旧 `error`，会把上一篇的草稿或「正在回复」带到下一篇。
3. 加载失败只有红字，没有「重试」按钮（与笔记列表/任务列表的失败可重试不一致）。

## 目标
切笔记时评论列表与草稿不串稿；慢请求不得写回已离开的笔记；加载失败可重试。不改评论表结构、RLS、块级评论、权限模型、备份/还原、也不动冲突对话框与历史恢复。

## 执行步骤（按顺序，一步做完再做下一步）
1. `git checkout master && git pull origin master`，确认 HEAD 为 `821f49b` 或更新；`git checkout -b fix/note-page-comments-isolation`。
2. 读 `note-page-comments.tsx` 全文，以及 `notes/[id]/page.tsx` 里对 `NotePageComments` 的挂载（约 1701 行）。把结论写进 `docs/handoff/note-comments-isolation-2026-10-16/PROGRESS.md`。
3. 最小修复（优先抽可测纯逻辑，再接线组件）：
   a) 为加载加 generation / requestId（或 AbortController）：`noteId` 变化或新一轮 load 开始时作废旧请求；旧请求返回后**不得** `setThreads` / `setLoading(false)` / 调 `onCountChange`。
   b) `noteId` 变化时立刻清空 `text`、`replyTo`，并清掉上一篇的 `error`；可选：先把 `threads` 置空并 `loading=true`，避免闪旧评论。
   c) 加载失败时展示「评论加载失败」+「重试」按钮（调用同一 `loadThreads`）；成功后清 error。
   d) `submit` / `toggleResolved` / `deleteThread` 若在 await 后发现 `noteId` 已变（或 generation 已作废），不要把结果写回 UI；发送仍绑定发起时的 noteId（insert 的 `note_id` 用发起时快照），避免写到错误笔记——若发现当前实现已用闭包 noteId，确认切走后不会误 setState 即可。
4. 单测：给 generation 守卫或抽出来的小函数写 vitest（例如「旧 generation 的结果应丢弃」「noteId 切换应重置草稿态」）。若不便测 React 组件，把「是否应应用本次结果」抽成纯函数再测。现有相关测试保持全绿。
5. 本地验证并记录退出码：`corepack pnpm -C apps/web exec tsc --noEmit`、`corepack pnpm -C apps/web lint`、`corepack pnpm -C apps/web exec vitest run`。全部通过才继续。
6. 提交（如 `fix(notes): isolate page comments when switching notes`），只 add 本次代码/测试文件（`docs/handoff/*` 保持未跟踪）；push 分支，`gh pr create`，正文写清问题、改法、测试。等 CI 全绿后 `gh pr merge --squash --delete-branch`，再 `git checkout master && git pull` 同步。CI 失败就看真实日志修；Docker Hub 限流等与改动无关的基础设施失败可重跑该 job；修不了就停下写交接。

## 禁止
不 force push、不直推 master、不改 3000/3200 端口上的服务、不动 .env、不写密钥、不改评论 DB schema / RLS、不顺手改冲突对话框或历史面板、不做待办/画布模块、不把头像「我」改成真实用户名（那是另一个任务）。

## 额度与交接（必须遵守）
官方没有「额度降到 3%」的事件钩子，你要自己保证：
- 每完成上面一个步骤，就把进度追加写到 `docs/handoff/note-comments-isolation-2026-10-16/PROGRESS.md`（做了什么、当前分支/提交、下一步）。这样随时断掉下一个 Agent 都能接。
- 若你能查到自己的额度，剩余 ≤5% 时开始准备交接，≤3% 时立即停新工作。
- 一旦遇到额度/限流/配额类报错，立刻停止编码，写 `docs/handoff/note-comments-isolation-2026-10-16/HANDOFF.md`（目标、分支、HEAD、已完成、未完成、验证结果、下一步）和可直接粘贴的 `PROMPT.md`，然后退出。

## 结束汇报（中文）
做了什么、分支/提交/PR 链接、各验证命令结果、是否合并、剩余事项。
