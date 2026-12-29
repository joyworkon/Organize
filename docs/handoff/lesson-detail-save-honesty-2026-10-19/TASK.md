# 任务：复盘详情保存失败被静默（规划：五狗；执行：Kimi K3Max）

**执行 Agent：Kimi（`kimi-code/k3` + thinking.effort=max，即 K3Max）**。Codex 约到 2026-10-22 前不可用。难度：小（单页面 handleSave 一个写路径）。

仓库 `/Users/k/Documents/ZCode/Organize`，基线 master `bb14e1c`（#444 resource-tag-mutation-honesty 已由 Kimi K3Max 合并）。只做下面这件事，不要扩大范围。

## 背景
`docs/design/migration-plan.md` 测试矩阵「data & network」：失败可重试、不假装成功、状态配文字。`apps/web/app/(main)/lessons/[id]/page.tsx` 的 `handleSave`：

1. **属实（请复核）**。整个函数只有 `try/finally`，没有 `catch`：`lessons` insert/update 返回 `error` 时 `throw error` 变成未处理的 Promise 拒绝，用户**看不到任何提示**，只看到按钮恢复可点，以为保存了。
2. **属实（请复核）**。新建分支：`lessons` 插入成功后 `await supabase.from("lesson_tags").insert(links);` **完全不看返回的 error**，标签关联失败静默，跳转后标签消失。（编辑分支已有 `tagSaveFailed` + toast「标签保存失败」，新建分支应同口径。）
3. **属实（请复核）**。编辑分支 `update(payload).eq("id", lessonId)` 不带 `.select("id")`：RLS/已删除导致 0 行更新时 `error` 为 null，页面照样跳转、假装保存成功。
4. `if (!user) return;` 静默返回，没有提示（登录过期）。

## 目标
1. **最小改动**。建议在 `apps/web/lib/lessons/` 新增小纯函数文件（如 `detail-save.ts`，参照同目录 `detail-tags.ts` 写法），集中「写结果 → 是否成功/文案」判定，便于单测；页面只按结果分支。
2. 正文保存失败（insert/update `error`、update 0 行、未登录、网络异常）→ destructive toast（如「保存复盘失败，请重试」；0 行可写「复盘不存在或无权限编辑」；未登录「登录已过期，请重新登录」），**不跳转**，保留用户已输入内容，可再次点击保存。
3. 新建分支 `lesson_tags` 插入失败 → 复盘本体已保存，按编辑分支同口径 toast「标签保存失败」后照常跳转（不阻断）。
4. 编辑分支 update 加 `.select("id")` 判 0 行。现有 `planLessonTagSave` / 标签 replace 逻辑与 toast 保持不变。
5. toast 用现有 `import { toast } from "@/hooks/use-toast"`；副作用不要放进 setState updater（AGENTS.md）。
6. **单测**：新增 `apps/web/lib/lessons/detail-save.test.ts`，覆盖：insert 成功；insert error；update 成功（1 行）；update error；update 0 行；新建 tag link error → 正文成功但标签失败；未登录。不新增依赖。
7. **勿做**：不改 `handleDelete`、加载逻辑（detail-tags / detail-link-options / detail-linked-titles 的加载部分）、`planLessonTagSave` 语义、lessons 列表页、schema/RLS/迁移、API 路由、e2e、`globals.css`；不新增依赖；不改成 RPC/事务。

## 执行步骤（按顺序）
1. `git checkout master && git pull origin master`（osxkeychain 挂起就用 `git -c 'credential.helper=!gh auth git-credential' pull origin master`），确认 HEAD 为 `bb14e1c` 或更新；`git checkout -b fix/lesson-detail-save-honesty`。**提交时只 add 本任务业务文件与本目录 PROGRESS.md**；其它未跟踪 `docs/handoff/*` 及别的目录未提交的 PROGRESS 改动保持不动。切分支或 `gh pr merge` 切回 master 被本地 dirty handoff 卡住：先 `git stash push -m …`（只 stash 已跟踪改动），最后 stash pop；不要在特性分支上产生本地 merge 提交。
2. 核对背景 1–4 是否属实，写入 PROGRESS.md。若已修好则说明并停止。
3. 按「目标」做最小修改 + 单测。
4. 本地验证（仓库根目录）：
   - `corepack pnpm -C apps/web exec tsc --noEmit`
   - `corepack pnpm -C apps/web lint`
   - `corepack pnpm -C apps/web exec vitest run`（全量）
   记录退出码与 vitest 数（基线 **2277 passed / 2 skipped**，新增单测相应 +N）。不在本地跑 e2e。
5. 提交 → push → `gh pr create` → 等 CI 五项（verify / db-test / e2e-test / sw-e2e / collab-e2e）全绿 → `gh pr merge --squash --delete-branch` → 本地切回 master 并 pull；确认远端特性分支已删（未删就 `git push origin --delete <分支>`）。不 force push、不直推 master。每步追加 PROGRESS.md。CI 失败就看日志修复再普通 push；无关 flake 可 `gh run rerun --failed` 一次。
6. **合并后不要再开只改 PROGRESS.md 的文档 PR**：最终状态写本地 PROGRESS.md（保持未提交），然后**退出进程**。

## 完成定义
- PR 已 squash 合并进 master，本地 master 已同步，远端分支已删，进程已退出。
- 复盘保存任何失败（insert/update error、0 行、未登录、网络异常）都有可见 toast 且不跳转；新建时标签关联失败有 toast；成功路径行为不变。
- 未改勿做清单文件；tsc / lint / vitest 全绿；CI 五项全绿。

## 额度/限流
若额度剩约 3% 或遇限流/配额报错：写 HANDOFF.md + PROMPT.md（已完成/未完成步骤、确切文件与命令）后退出。
