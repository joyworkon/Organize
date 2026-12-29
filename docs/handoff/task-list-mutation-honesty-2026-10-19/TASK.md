# 任务：任务清单删除/更新写失败与 RLS 0 行被静默（规划：五狗；执行：Kimi K3Max）

**执行 Agent：Kimi（`kimi-code/k3` + thinking.effort=max，即 K3Max）**。Codex 约到 2026-10-22 前不可用。难度：小（单 hook 两个写路径）。

仓库 `/Users/k/Documents/ZCode/Organize`，基线 master `7e42e7a`（#442 note-page-comments-submit-rollback-honesty 已由 Kimi K3Max 合并）。只做下面这件事，不要扩大范围。

## 背景
`docs/design/migration-plan.md` 测试矩阵「data & network」：失败可重试、不假装成功、状态配文字。`apps/web/lib/tasks/repository.ts`：

1. **属实（请复核）**。`deleteList`（约 238–249 行）两步写：`tasks.update({ list_id: null }).eq("list_id", listId)` 与 `task_lists.update({ deleted_at }).eq("id", listId)` 都 `await` 了但**完全忽略返回的 `error`**（supabase 不抛异常），所以写失败时 catch 不触发：侧栏乐观移除了清单、不 toast、`fetchAll()` 后清单又冒出来或（RLS 0 行时）用户以为删了其实没删。
2. **属实（请复核）**。软删清单若被 RLS 拒绝（0 行、error=null）同样静默。
3. 两步非原子：第一步（任务移到未分类）成功、第二步失败时，任务已被移出但清单还在，现在无任何提示。
4. `updateList`（约 225–235 行）检查了 error，但没 `.select("id")`，RLS 0 行时假装成功。

## 目标
1. **最小改动**，建议把两步远端写抽成纯函数（如 `apps/web/lib/tasks/task-list-mutation.ts`，可参照同目录 `repository-load.ts` 的写法），返回结构化结果，例如 `{ ok: true } | { ok: false, stage: "move-tasks" | "delete-list" }`：
   - 第一步：检查 `error`（0 行是正常的——空清单没有任务，不要当失败）。失败 → `stage: "move-tasks"`，不再执行第二步。
   - 第二步：加 `.select("id")`；`error`、0 行、抛异常都视为失败 → `stage: "delete-list"`。
   - 异常一律在函数内捕获，不向外抛未处理 rejection。
2. `deleteList` 使用该结果：
   - 成功：行为不变（`fetchAll()`）。
   - `move-tasks` 失败：`setLists(prev)` 回滚，destructive toast「删除清单失败，已回滚」（沿用现有文案）。
   - `delete-list` 失败：回滚清单列表，并 `await fetchAll()` 反映真实状态（任务可能已移到未分类），destructive toast 用更具体的简短中文，如「清单未能删除，其中任务已移到未分类，请重试」（可微调，保持简短）。
3. `updateList`：远端链加 `.select("id")`，0 行视为失败，走现有回滚 + toast「更新清单失败，已回滚」。
4. **单测**：新增 `task-list-mutation.test.ts`（或同等位置），fake supabase 照抄同目录 `repository-load.test.ts` 的写法，覆盖：全成功；第一步 error → stage move-tasks 且未调用第二步；第二步 error；第二步 0 行；第二步抛异常；空清单（第一步 0 行）仍视为成功。如 updateList 的 0 行判定也抽了小纯函数，补 1–2 个用例。不新增依赖。
5. **勿做**：不改 togglePin / softDeleteTask / updateTask / createList / fetchAll / 离线队列与 applyAtomicUpdate；不改 sidebar.tsx（除非类型签名必须，原则上不需要）；不改 schema/RLS/迁移、API 路由、e2e、`globals.css`；不新增依赖；不改为数据库 RPC/事务。

## 执行步骤（按顺序）
1. `git checkout master && git pull origin master`（osxkeychain 挂起就用 `git -c 'credential.helper=!gh auth git-credential' pull origin master`），确认 HEAD 为 `7e42e7a` 或更新；`git checkout -b fix/task-list-mutation-honesty`。**提交时只 add 本任务业务文件与本目录 PROGRESS.md**；其它未跟踪 `docs/handoff/*` 及别的目录未提交的 PROGRESS 改动保持不动。切分支或 `gh pr merge` 切回 master 被本地 dirty handoff 卡住：先 `git stash push -m …`（只 stash 已跟踪改动），最后 stash pop；不要在特性分支上产生本地 merge 提交。
2. 核对背景 1–4 是否属实，写入 PROGRESS.md。若已修好则说明并停止。
3. 按「目标」做最小修改 + 单测。
4. 本地验证（仓库根目录）：
   - `corepack pnpm -C apps/web exec tsc --noEmit`
   - `corepack pnpm -C apps/web lint`
   - `corepack pnpm -C apps/web exec vitest run`（全量）
   记录退出码与 vitest 数（基线 **2254 passed / 2 skipped**，新增单测相应 +N）。不在本地跑 e2e。
5. 提交 → push → `gh pr create` → 等 CI 五项（verify / db-test / e2e-test / sw-e2e / collab-e2e）全绿 → `gh pr merge --squash --delete-branch` → 本地切回 master 并 pull；确认远端特性分支已删（未删就 `git push origin --delete <分支>`）。不 force push、不直推 master。每步追加 PROGRESS.md。CI 失败就看日志修复再普通 push；无关 flake 可 `gh run rerun --failed` 一次。
6. **合并后不要再开只改 PROGRESS.md 的文档 PR**：最终状态写本地 PROGRESS.md（保持未提交），然后**退出进程**。

## 完成定义
- PR 已 squash 合并进 master，本地 master 已同步，远端分支已删，进程已退出。
- 删除清单任一步写失败（error / 软删 0 行 / 异常）都有可见 toast 且 UI 反映真实状态，不再静默；更新清单 RLS 0 行不再假装成功；成功路径行为不变。
- 未改勿做清单文件；tsc / lint / vitest 全绿；CI 五项全绿。

## 额度/限流
若额度剩约 3% 或遇限流/配额报错：写 HANDOFF.md + PROMPT.md（已完成/未完成步骤、确切文件与命令）后退出。
