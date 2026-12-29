# 任务：页面评论发送失败时，新建线程的回滚删除结果被忽略（规划：五狗；执行：Kimi K3Max）

**执行 Agent：Kimi（`kimi-code/k3` + thinking.effort=max，即 K3Max）**。Codex 约到 2026-10-22 前不可用。难度：小（单组件单写路径）。

仓库 `/Users/k/Documents/ZCode/Organize`，基线 master `411dbb5`（#441 note-page-comments-mutation-honesty 已由 Kimi K3Max 合并）。只做下面这件事，不要扩大范围。

## 背景
`docs/design/migration-plan.md` 测试矩阵「data & network」：失败可重试、不假装成功、状态配文字。上一任务遗留：`apps/web/components/notes/note-page-comments.tsx` 的 `submit`（约 113–168 行）：

1. **属实（请复核）**。新建线程（`note_comment_threads` insert）成功、但写第一条评论（`note_comments` insert）失败时，会 `await supabase.from("note_comment_threads").delete().eq("id", createdThreadId)` 回滚，但**完全忽略回滚结果**：回滚返回 error、RLS 拒绝（0 行且 error=null）或抛异常时，数据库里留下一个没有评论的空线程，而 UI 只显示通用「评论发送失败，请稍后重试」，当前列表也不刷新——用户不知道有残留。
2. **属实（请复核）**。回滚若抛异常，会覆盖原始 commentError 进入 catch（文案相同，但语义上回滚失败被掩盖）。
3. 回滚 delete 也没有 `.eq("note_id", token.noteId)` 约束（toggle/delete 有）——可顺手加上，保持与其它写路径一致。

## 目标
1. **最小改动** `submit` 的回滚分支：
   - 回滚链改为 `.delete().eq("id", createdThreadId).eq("note_id", token.noteId).select("id")`，并包在独立 try/catch 内；`error`、0 行、抛异常都视为「回滚失败」。
   - 回滚成功：行为不变（抛出原 commentError，显示「评论发送失败，请稍后重试」）。
   - 回滚失败：显示更具体的简短中文文案，如「评论发送失败，且空评论未能撤回，请刷新后处理」（可微调措辞，保持简短）；并在 `isCurrent()` 时调用一次 `loadThreads()` 让列表反映真实状态（loadThreads 自己吞错）。注意 loadThreads 会清空 draft.error 的话，要保证失败文案最终仍可见（先 await loadThreads 再设置文案，或核对 loadThreads 实际行为后选正确顺序）。
   - 草稿文字在任何失败时都保留（现状即如此，保持）。
   - 仍遵守 `isCurrent()`：切笔记后不写回当前 UI。
2. **单测**：在 `note-page-comments.test.tsx` 补 2–3 个用例（评论 insert 失败 + 回滚成功 → 通用失败文案、草稿保留；评论 insert 失败 + 回滚 0 行 → 具体文案；回滚抛异常 → 具体文案、无未处理 rejection）。照抄现有 fake supabase 写法（上一任务已补 update/delete 链），不新增依赖。
3. **勿做**：不改 toggleResolved / deleteThread / loadThreads / 草稿与切笔记逻辑（除上面所需的调用顺序外）；不改 editor-dialogs.tsx、block-*-load.ts、schema/RLS/迁移、API 路由、e2e、`globals.css`；不新增依赖；不重构组件结构。

## 执行步骤（按顺序）
1. `git checkout master && git pull origin master`（osxkeychain 挂起就用 `git -c 'credential.helper=!gh auth git-credential' pull origin master`），确认 HEAD 为 `411dbb5` 或更新；`git checkout -b fix/note-page-comments-submit-rollback-honesty`。**提交时只 add 本任务业务文件与本目录 PROGRESS.md**；其它未跟踪 `docs/handoff/*` 及别的目录未提交的 PROGRESS 改动保持不动。切分支或 `gh pr merge` 切回 master 被本地 dirty handoff 卡住：先 `git stash push -m …`（只 stash 已跟踪改动），最后 stash pop；不要在特性分支上产生本地 merge 提交。
2. 核对背景 1–3 是否属实，写入 PROGRESS.md。若已修好则说明并停止。
3. 按「目标」做最小修改 + 单测。
4. 本地验证（仓库根目录）：
   - `corepack pnpm -C apps/web exec tsc --noEmit`
   - `corepack pnpm -C apps/web lint`
   - `corepack pnpm -C apps/web exec vitest run`（全量）
   记录退出码与 vitest 数（基线 **2251 passed / 2 skipped**，新增单测相应 +N）。不在本地跑 e2e。
5. 提交 → push → `gh pr create` → 等 CI 五项（verify / db-test / e2e-test / sw-e2e / collab-e2e）全绿 → `gh pr merge --squash --delete-branch` → 本地切回 master 并 pull；确认远端特性分支已删（未删就 `git push origin --delete <分支>`）。不 force push、不直推 master。每步追加 PROGRESS.md。CI 失败就看日志修复再普通 push；无关 flake 可 `gh run rerun --failed` 一次。
6. **合并后不要再开只改 PROGRESS.md 的文档 PR**：最终状态写本地 PROGRESS.md（保持未提交），然后**退出进程**。

## 完成定义
- PR 已 squash 合并进 master，本地 master 已同步，远端分支已删，进程已退出。
- 发送评论失败且新建线程回滚失败（error / 0 行 / 异常）时有具体可见文案并刷新列表，不再静默留下空线程；回滚成功路径行为不变。
- 未改勿做清单文件；tsc / lint / vitest 全绿；CI 五项全绿。

## 额度/限流
若额度剩约 3% 或遇限流/配额报错：写 HANDOFF.md + PROMPT.md（已完成/未完成步骤、确切文件与命令）后退出。
