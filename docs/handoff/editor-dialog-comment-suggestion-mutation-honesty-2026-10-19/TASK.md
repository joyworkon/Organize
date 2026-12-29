# 任务：区块评论 / 编辑建议对话框写操作失败被静默吞掉（规划：五狗；执行：Kimi K3Max）

**执行 Agent：Kimi（`kimi-code/k3` + thinking.effort=max，即 K3Max）**。Codex 约到 2026-10-22 前不可用。难度：小（单文件两个对话框的写路径诚实性）。

仓库 `/Users/k/Documents/ZCode/Organize`，基线 master `dc75116`（#438 reading-list-mutation-honesty 已由 Kimi K3Max 合并）。只做下面这件事，不要扩大范围。

## 背景
`docs/design/migration-plan.md` 测试矩阵「data & network」：失败可重试、不假装成功、状态配文字。#437（内嵌数据库块）、#438（稍后读列表）已修好写路径诚实性；规划方核查发现编辑器 `apps/web/components/editor/editor-dialogs.tsx` 里两个对话框的写路径仍不诚实：

1. **属实（请复核）**。`CommentDialog` 的 `mutate`（约 211–214 行）：`fetch PATCH/DELETE /api/notes/${noteId}/comments` 后仅 `if (response.ok) await reload();`——`!response.ok` 时零反馈；且**无 try/catch**，网络异常变成未处理的 Promise rejection（调用处是 `onClick={() => mutate(...)}` / `void mutate(...)`）。影响：解决/重新打开线程、删除线程、删除评论、编辑评论（`editComment` → `mutate("PATCH", { commentId, body })`）失败都像「点了没反应」。
2. **属实**。`SuggestionDialog` 的 `decide`（约 282–296 行）：`PATCH /api/notes/${noteId}/suggestions` 后仅 `if (response.ok) await reload();`——失败静默、无 try/catch。注意 `status === "accepted"` 时**已先把建议内容写进编辑器**，PATCH 失败则编辑器已改但建议仍显示待处理，用户无从知道。
3. **对照（已诚实，勿改行为）**：`CommentDialog.submit` 与 `SuggestionDialog.create` 已有 `setError(...)` + 网络异常兜底；`CommentDialog` 加载已有 `loadError` + 重试（`nextBlockCommentsAfterLoad`）。

## 目标
1. **最小改动** `apps/web/components/editor/editor-dialogs.tsx`：
   - `CommentDialog.mutate`：包 try/catch；开始时 `setError("")`；`!response.ok` 时读 `data.error`（`response.json()` 可能失败，需兜底）并 `setError(…)`；网络异常 `setError("网络异常，…失败")`。复用对话框里已有的 `{error && <p className="editor-dialog-error">…</p>}` 展示，不新增 UI 组件。
   - 文案按操作区分为佳（可给 `mutate` 增加一个 `failureLabel` 参数）：「解决评论失败」「重新打开评论失败」「删除评论线程失败」「删除评论失败」「编辑评论失败」；有服务端 message 时优先用它。
   - 成功路径保持 `await reload()` 不变；reload 本身失败交给已有 loadError 机制，不要重复报错。
   - `SuggestionDialog.decide`：包 try/catch；PATCH `!ok` 或网络异常时 `setError(...)`。`accepted` 且 PATCH 失败时文案需说明「建议内容已写入编辑器，但标记为已接受失败，请重试或手动撤销」之类（不要回滚编辑器内容，也不要改接受前的快照校验逻辑）。`rejected` 失败：「拒绝建议失败」。
2. **可选纯函数**（推荐，便于单测）：例如 `apps/web/lib/editor/dialog-mutation-error.ts`，把 `{ ok, status?, serverMessage?, networkError? , fallback }` 映射成展示文案；配同名 `.test.ts` 3–6 个用例。不强制，但全量 vitest 须仍绿。
3. **勿做**：不改 `submit`/`create` 已有行为、不改评论/建议加载路径（包括 `SuggestionDialog.reload` 的静默加载——留给后续任务）、不改 `/api/notes/*/comments`、`/api/notes/*/suggestions` 路由、不改 `note-page-comments.tsx`、不改 schema/RLS、不改 e2e、不改 `globals.css`、不新增依赖、不重构对话框结构。

## 执行步骤（按顺序）
1. `git checkout master && git pull origin master`（osxkeychain 挂起就用 `git -c 'credential.helper=!gh auth git-credential' pull origin master`），确认 HEAD 为 `dc75116` 或更新；`git checkout -b fix/editor-dialog-mutation-honesty`。**提交时只 add 本任务业务文件与本目录 PROGRESS.md**；其它未跟踪 `docs/handoff/*` 及别的目录未提交的 PROGRESS 改动保持不动。切分支被本地 dirty handoff 卡住：先 `git stash push -m …`（只 stash 已跟踪改动），最后 stash pop。
2. 核对背景 1–3 是否属实，写入 PROGRESS.md。若已修好则说明并停止。
3. 按「目标」做最小修改（+ 可选单测）。
4. 本地验证（仓库根目录）：
   - `corepack pnpm -C apps/web exec tsc --noEmit`
   - `corepack pnpm -C apps/web lint`
   - `corepack pnpm -C apps/web exec vitest run`（全量）
   记录退出码与 vitest 数（基线 **2237 passed / 2 skipped**；若新增单测则相应 +N）。不在本地跑 e2e。
5. 提交 → push → `gh pr create` → 等 CI 五项（verify / db-test / e2e-test / sw-e2e / collab-e2e）全绿 → `gh pr merge --squash --delete-branch` → 本地切回 master 并 pull；确认远端特性分支已删。不 force push、不直推 master。每步追加 PROGRESS.md。CI 失败就看日志修复再普通 push；无关 flake 可 `gh run rerun --failed` 一次。
6. **合并后不要再开只改 PROGRESS.md 的文档 PR**：最终状态写本地 PROGRESS.md（保持未提交），然后**退出进程**。

## 完成定义
- PR 已 squash 合并进 master，本地 master 已同步，远端分支已删，进程已退出。
- 区块评论解决/重开/删除线程/删除评论/编辑评论失败与编辑建议接受/拒绝失败都有可见错误文字，不再静默，也不再产生未处理的 Promise rejection。
- 未改勿做清单文件；tsc / lint / vitest 全绿；CI 五项全绿。

## 额度/限流
若额度剩约 3% 或遇限流/配额报错：写 HANDOFF.md + PROMPT.md（已完成/未完成步骤、确切文件与命令）后退出。
