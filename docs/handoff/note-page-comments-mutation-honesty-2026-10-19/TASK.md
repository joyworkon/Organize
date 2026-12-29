# 任务：页面评论「解决/重新打开/删除」被 RLS 拒绝时假装成功（规划：五狗；执行：Kimi K3Max）

**执行 Agent：Kimi（`kimi-code/k3` + thinking.effort=max，即 K3Max）**。Codex 约到 2026-10-22 前不可用。难度：小（单组件两个写路径）。

仓库 `/Users/k/Documents/ZCode/Organize`，基线 master `4fd8b5a`（#440 editor-suggestion-dialog-load-honesty 已由 Kimi K3Max 合并）。只做下面这件事，不要扩大范围。

## 背景
`docs/design/migration-plan.md` 测试矩阵「data & network」：失败可重试、不假装成功、状态配文字。规划方核查 `apps/web/components/notes/note-page-comments.tsx`：

1. **属实（请复核）**。`toggleResolved`（约 168–181 行）与 `deleteThread`（约 183–196 行）用 supabase `.update(...)` / `.delete()` + `.eq("id").eq("note_id")`，只检查 `error`。Supabase/PostgREST 在 **RLS 拒绝或行不存在时返回 0 行且 error=null**，于是 UI 当成成功、重新加载后线程原样还在，用户看不到任何失败提示——「假装成功」。
2. **属实（请复核）**。两函数没有 try/catch；`supabase` 调用若抛异常（如 `getUser`/网络层异常），经 `onClick={() => void toggleResolved(thread)}` 变成未处理 rejection，无可见反馈。
3. **属实（请复核）**。两按钮没有进行中状态，可连点重复提交。
4. `submit` 里新建线程后写评论失败的回滚 `delete` 忽略了结果——**本任务不改**（只记录到 PROGRESS 作为遗留）。

## 目标
1. **最小改动** `toggleResolved` / `deleteThread`：
   - 在 `.update/.delete` 链上加 `.select("id")`，`error` 或返回行数为 0 都视为失败，显示现有文案（「评论状态更新失败」/「删除评论失败」），可在 0 行时用更具体文案如「无权限或评论已不存在」——二选一，保持简短中文。
   - 整体 try/catch：异常也走相同失败文案；仍遵守 `isCurrent()`（切笔记后不写回当前 UI）。
   - 新增按线程 id 的进行中状态（如 `pendingThreadId` 或 `Set`），进行中时对应按钮 `disabled`，结束后清除；不要阻塞其它线程或发送框。
   - 成功后仍 `await loadThreads()`（它自己吞错并设置加载失败提示），保持。
2. **单测**：在现有 `note-page-comments.test.tsx` 补 2–4 个用例（0 行 → 显示失败文案；抛异常 → 显示失败文案不崩；成功 → 重新加载）。照抄文件里现有 supabase mock 写法，不新增依赖。若纯逻辑适合抽到 `note-page-comments-state.ts` 可抽小函数并单测，但不要改其现有导出行为。
3. **勿做**：不改 `submit`、`loadThreads`、草稿/切笔记逻辑；不改 editor-dialogs.tsx、block-comments-load.ts、block-suggestions-load.ts；不改 schema/RLS/迁移、API 路由、e2e、`globals.css`；不新增依赖；不重构组件结构。

## 执行步骤（按顺序）
1. `git checkout master && git pull origin master`（osxkeychain 挂起就用 `git -c 'credential.helper=!gh auth git-credential' pull origin master`），确认 HEAD 为 `4fd8b5a` 或更新；`git checkout -b fix/note-page-comments-mutation-honesty`。**提交时只 add 本任务业务文件与本目录 PROGRESS.md**；其它未跟踪 `docs/handoff/*` 及别的目录未提交的 PROGRESS 改动保持不动。切分支或 `gh pr merge` 切回 master 被本地 dirty handoff 卡住：先 `git stash push -m …`（只 stash 已跟踪改动），最后 stash pop；不要在特性分支上产生本地 merge 提交。
2. 核对背景 1–3 是否属实，写入 PROGRESS.md。若已修好则说明并停止。
3. 按「目标」做最小修改 + 单测。
4. 本地验证（仓库根目录）：
   - `corepack pnpm -C apps/web exec tsc --noEmit`
   - `corepack pnpm -C apps/web lint`
   - `corepack pnpm -C apps/web exec vitest run`（全量）
   记录退出码与 vitest 数（基线 **2247 passed / 2 skipped**，新增单测相应 +N）。不在本地跑 e2e。
5. 提交 → push → `gh pr create` → 等 CI 五项（verify / db-test / e2e-test / sw-e2e / collab-e2e）全绿 → `gh pr merge --squash --delete-branch` → 本地切回 master 并 pull；确认远端特性分支已删（未删就 `git push origin --delete <分支>`）。不 force push、不直推 master。每步追加 PROGRESS.md。CI 失败就看日志修复再普通 push；无关 flake 可 `gh run rerun --failed` 一次。
6. **合并后不要再开只改 PROGRESS.md 的文档 PR**：最终状态写本地 PROGRESS.md（保持未提交），然后**退出进程**。

## 完成定义
- PR 已 squash 合并进 master，本地 master 已同步，远端分支已删，进程已退出。
- 页面评论「解决/重新打开/删除」在 RLS 拒绝（0 行）或异常时有可见错误文字，不再假装成功、不产生未处理 rejection；进行中按钮禁用防重复点击。
- 未改勿做清单文件；tsc / lint / vitest 全绿；CI 五项全绿。

## 额度/限流
若额度剩约 3% 或遇限流/配额报错：写 HANDOFF.md + PROMPT.md（已完成/未完成步骤、确切文件与命令）后退出。
