# 任务：标签管理页重命名/删除失败被静默（规划：五狗；执行：Kimi K3Max）

**执行 Agent：Kimi（`kimi-code/k3` + thinking.effort=max，即 K3Max）**。Codex 约到 2026-10-22 前不可用。难度：小（单页面两个写路径）。

仓库 `/Users/k/Documents/ZCode/Organize`，基线 master `c09e539`（#445 lesson-detail-save-honesty 已由 Kimi K3Max 合并）。只做下面这件事，不要扩大范围。

## 背景
`docs/design/migration-plan.md` 测试矩阵「data & network」：失败可重试、不假装成功、状态配文字。`apps/web/app/(main)/tags/page.tsx`：

1. **属实（请复核）**。`handleEdit`：`update({ name, color }).eq("id", editTarget.id)` 只有 `try/finally`、`if (!error) {...}`。返回 `error`（例如改成与已有标签重名触发唯一约束 `user_id,name`、网络失败）时**什么提示都没有**，对话框不关、按钮恢复，用户不知道为什么。抛异常（网络）则成为未处理拒绝。
2. **属实（请复核）**。`handleEdit` 不带 `.select("id")`：RLS/已被删除导致 0 行更新时 `error` 为 null，对话框关闭、刷新，看起来像成功但其实没改。
3. **属实（请复核）**。`handleDelete`：`delete().eq("id", deleteTarget.id)` 同样只有 `if (!error)`，失败无任何提示；0 行删除（已被删/无权限）静默当成功。
4. `handleCreate` 已有 `setCreateError` 显示错误，**不在本任务范围**，保持不变。

## 目标
1. **最小改动**。建议在 `apps/web/lib/tags/` 新增小纯函数文件（如 `tag-manage-mutation.ts`，参照同目录 `resource-tag-mutation.ts` 写法），集中「写结果 → 成功/失败文案」判定，便于单测；页面只按结果分支。
2. 重命名/改色失败：
   - 唯一约束冲突（Postgres code `23505`）→ destructive toast「已有同名标签」（或同义清晰文案），对话框保持打开、保留输入，可修改后重试。
   - 其它 error / 网络异常 → destructive toast「保存标签失败，请重试」，对话框保持打开。
   - update 加 `.select("id")`，0 行 → toast「标签不存在或无权限编辑」，关闭对话框并 `fetchTags()` 刷新列表。
3. 删除失败：error / 网络异常 → destructive toast「删除标签失败，请重试」，保留确认对话框或至少不清掉列表项；delete 加 `.select("id")`，0 行 → toast「标签不存在或已被删除」并 `fetchTags()` 刷新。成功路径（关闭对话框、清 selectedTag、fetchTags、派发 `organize:tags-changed`）保持不变。
4. 加 `catch`，不留未处理 Promise 拒绝；`finally` 里照旧复位 `editing`/`deleting`。
5. toast 用页面已有的 `import { toast } from "@/hooks/use-toast"`；副作用不要放进 setState updater（AGENTS.md）。
6. **单测**：新增 `apps/web/lib/tags/tag-manage-mutation.test.ts`，覆盖：update 成功（1 行）；update 23505；update 其它 error；update 0 行；delete 成功；delete error；delete 0 行；抛异常。不新增依赖。
7. **勿做**：不改 `handleCreate`、加载逻辑（all-tags-load / tag-counts / tag-detail-load）、`components/tags/use-tags.ts`、其它页面、schema/RLS/迁移、API 路由、e2e、`globals.css`；不新增依赖；不改成 RPC/事务。

## 执行步骤（按顺序）
1. `git checkout master && git pull origin master`（osxkeychain 挂起就用 `git -c 'credential.helper=!gh auth git-credential' pull origin master`），确认 HEAD 为 `c09e539` 或更新；`git checkout -b fix/tags-page-edit-delete-honesty`。**提交时只 add 本任务业务文件与本目录 PROGRESS.md**；其它未跟踪 `docs/handoff/*` 及别的目录未提交的 PROGRESS 改动保持不动。切分支或 `gh pr merge` 切回 master 被本地 dirty handoff 卡住：先 `git stash push -m …`（只 stash 已跟踪改动），最后 stash pop；不要在特性分支上产生本地 merge 提交。
2. 核对背景 1–3 是否属实，写入 PROGRESS.md。若已修好则说明并停止。
3. 按「目标」做最小修改 + 单测。
4. 本地验证（仓库根目录）：
   - `corepack pnpm -C apps/web exec tsc --noEmit`
   - `corepack pnpm -C apps/web lint`
   - `corepack pnpm -C apps/web exec vitest run`（全量）
   记录退出码与 vitest 数（基线 **2288 passed / 2 skipped**，新增单测相应 +N）。不在本地跑 e2e。
5. 提交 → push → `gh pr create` → 等 CI 五项（verify / db-test / e2e-test / sw-e2e / collab-e2e）全绿 → `gh pr merge --squash --delete-branch` → 本地切回 master 并 pull；确认远端特性分支已删（未删就 `git push origin --delete <分支>`）。不 force push、不直推 master。每步追加 PROGRESS.md。CI 失败就看日志修复再普通 push；无关 flake 可 `gh run rerun --failed` 一次。
6. **合并后不要再开只改 PROGRESS.md 的文档 PR**：最终状态写本地 PROGRESS.md（保持未提交），然后**退出进程**。

## 完成定义
- PR 已 squash 合并进 master，本地 master 已同步，远端分支已删，进程已退出。
- 标签重命名/改色、删除的任何失败（error、重名、0 行、网络异常）都有可见 toast，不再静默或假装成功；成功路径行为不变。
- 未改勿做清单文件；tsc / lint / vitest 全绿；CI 五项全绿。

## 额度/限流
若额度剩约 3% 或遇限流/配额报错：写 HANDOFF.md + PROMPT.md（已完成/未完成步骤、确切文件与命令）后退出。
