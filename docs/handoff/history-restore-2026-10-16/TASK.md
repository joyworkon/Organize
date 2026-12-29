# 任务：历史恢复前先保全当前未保存稿（规划：五狗；执行：ZCode）

仓库 /Users/k/Documents/ZCode/Organize，基线 master `3a64360`（#349 已合并）。只做下面这一件事，不要扩大范围。

## 背景
#349 交接登记的遗留问题：`restorePreviewVersion` 恢复历史版本前不等待当前稿保存，快速恢复可能丢失未上传编辑。属于 migration-plan「历史/冲突/评论」族，约束：恢复、冲突比较、评论锚点与权限不改；**旧本地稿必须保全**。

## 执行步骤（按顺序，一步做完再做下一步）
1. `git checkout master && git pull origin master`，确认 HEAD 为 3a64360 或更新；`git checkout -b fix/history-restore-preserve-draft`。
2. 用 `rg -n "restorePreviewVersion" apps/web` 找到定义和所有调用点；再读 `components/notes/note-history-panel.tsx`、`note-history-preview.tsx`、`lib/notes/note-save-session.ts`、`hooks/use-note-session.ts`，找出当前保存会话里"立即保存/flush 并等待完成"的现成方法（不要新写第二套保存逻辑）。
3. 修改：恢复前若当前稿 dirty 或有待上传 mutation，先调用现成 flush 并 await 完成；flush 失败（离线/报错）时**不要恢复**，给出可重试的失败提示，保留当前稿。成功后再走原恢复流程。不改恢复本身的数据协议、revision 顺序和权限判断。
4. 补单测（vitest，放在相邻 *.test.ts）：覆盖 a) 无脏稿直接恢复；b) 有脏稿先 flush 后恢复，顺序正确；c) flush 失败不恢复、当前稿还在。
5. 本地验证并记录退出码：`corepack pnpm -C apps/web exec tsc --noEmit`、`corepack pnpm -C apps/web lint`、`corepack pnpm -C apps/web exec vitest run`（命令以仓库 package.json 实际脚本为准）。全部通过才继续。
6. 提交（conventional commit，如 `fix(notes): flush unsaved draft before restoring history`），push 分支，用 `gh pr create` 开 PR，正文写清问题、改法、测试。等 CI 全绿后 `gh pr merge --squash --delete-branch`，再同步 master。CI 失败就修，修不了就停下写交接。

## 禁止
不 force push、不直推 master、不改 3000/3200 端口上的服务、不写密钥、不顺手修其他遗留项（legacy taskItem 回填等留给下一任务）。

## 额度与交接（必须遵守）
官方没有"额度降到 3%"的事件钩子，你要自己保证：
- 每完成上面一个步骤，就把进度追加写到 `docs/handoff/history-restore-2026-10-16/PROGRESS.md`（做了什么、当前分支/提交、下一步）。这样随时断掉下一个 Agent 都能接。
- 若你能查到自己的额度，剩余 ≤5% 时开始准备交接，≤3% 时立即停新工作。
- 一旦遇到额度/限流/配额类报错，立刻停止编码，写 `docs/handoff/history-restore-2026-10-16/HANDOFF.md`（目标、分支、HEAD、已完成、未完成、验证结果、下一步）和可直接粘贴的 `PROMPT.md`，然后退出。

## 结束汇报（中文）
做了什么、分支/提交/PR 链接、各验证命令结果、是否合并、剩余事项。
