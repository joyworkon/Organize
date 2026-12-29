# 任务：笔记内嵌数据库块写操作失败被静默吞掉（规划：五狗；执行：Kimi K3Max）

**执行 Agent：Kimi（`kimi-code/k3` + thinking.effort=max，即 K3Max）**。Codex 约到 2026-10-22 前不可用。难度：小～中（单一组件写路径诚实性）。

仓库 `/Users/k/Documents/ZCode/Organize`，基线 master `b2a706f`（#436 share-dialog-role-pending-honesty 已由 Kimi K3Max 合并）。只做下面这件事，不要扩大范围。

## 背景
`docs/design/migration-plan.md` 测试矩阵「data & network」：失败可重试、不假装成功、状态配文字。列表/角色加载诚实性已大量修好；规划方核查发现笔记 TipTap **内嵌数据库块** `apps/web/components/editor/extensions/database-block.tsx` 的**写路径**仍不诚实：

1. **属实（请复核）**。`handleAddRow`（约 131–141 行）：`POST /api/databases/.../rows` 后虽有 `if (!res.ok) throw`，但 `catch { /* ignore */ }`——失败时 UI 无任何反馈，用户点「加行」像没点。
2. **属实**。`patchViews`（约 91–101 行）：先 `setRecord({ ...record, views: newViews })` 乐观更新，再 `fetch PATCH`；`catch { /* 静默失败，本地已更新 */ }`——本地已当保存成功，服务端可能没写上，且**未检查 `res.ok`**（4xx/5xx 也不会进 catch）。
3. **属实**。`handleDeleteRow` / `handleUpdateCell` / `handleUpdateRowSort`：乐观改本地后 `fetch`，`catch { void load(); }`；同样**未检查 `res.ok`**。HTTP 失败时既不 reload 也不提示，乐观态留在错误结果上。
4. 加载路径已有 `error` state + 「重试」按钮（约 331–335 行）——可复用同一 `setError` 做写失败提示，或额外 toast；不要新造第二套无障碍错误通道。
5. `case "table"` 走独立的 `TableView`（自带 fetch/error）——**本任务不要改** `table-view.tsx`；只修 `database-block.tsx` 里 board/list/gallery/… 共用的写回调与 `patchViews`。

## 目标
1. **最小改动** `apps/web/components/editor/extensions/database-block.tsx`：
   - 所有写操作（`patchViews`、`handleAddRow`、`handleDeleteRow`、`handleUpdateCell`、`handleUpdateRowSort`）在 `fetch` 后检查 `res.ok`；非 ok 视为失败（可读 `res.json().catch` 取 error 文案，否则用固定中文如「保存视图失败」「添加行失败」等）。
   - 失败时：**不得**静默；`setError(...)`（复用现有错误条 + 重试，重试仍调 `load()` 即可）和/或 `toast({ variant: "destructive" })`（若用 toast：在线才弹，参考 `isOnline()` from `@/lib/offline/network`）。
   - `handleAddRow`：失败不改 `rows`（已是现状），但必须让用户看见错误。
   - `patchViews`：失败时回滚 `setRecord` 到调用前的 views（或 `void load()` 拉回真相），并提示；禁止「本地已更新 + 服务端失败」无反馈。
   - `handleDeleteRow` / `handleUpdateCell` / `handleUpdateRowSort`：失败时 `void load()` **或**回滚乐观更新，并提示；禁止留下错误乐观态且无文案。
2. **可选纯函数**（推荐，便于单测）：新建例如 `apps/web/lib/database/block-mutation-result.ts`，导出把 `{ ok, status?, bodyError? }` 映射成 `{ ok: true } | { ok: false; message: string }`；配 `block-mutation-result.test.ts` 3–6 个用例。不强制——若直接在组件里写清 `!res.ok` 分支也可，但须全量 vitest 仍绿。
3. **勿做**：不改 `table-view.tsx`、各 `*-view.tsx` 的内部实现、不改 `/api/databases*`、不改 schema/RLS、不改 e2e、不改 `globals.css`、不借机重构视图切换 UI、不新增依赖。加载失败路径保持现有行为。

## 执行步骤（按顺序）
1. `git checkout master && git pull origin master`（osxkeychain 挂起就用 `git -c 'credential.helper=!gh auth git-credential' pull origin master`），确认 HEAD 为 `b2a706f` 或更新；`git checkout -b fix/database-block-mutation-honesty`。**提交时只 add 本任务业务文件与本目录 PROGRESS.md**；其它未跟踪 `docs/handoff/*` 及别的目录未提交的 PROGRESS 改动保持不动。
2. 核对背景 1–5 是否属实，写入 PROGRESS.md。若已修好则说明并停止。
3. 按「目标」做最小修改（+ 可选单测）。
4. 本地验证（仓库根目录）：
   - `corepack pnpm -C apps/web exec tsc --noEmit`
   - `corepack pnpm -C apps/web lint`
   - `corepack pnpm -C apps/web exec vitest run`（全量）
   记录退出码与 vitest 数（基线 **2232 passed / 2 skipped**；若新增单测则相应 +N）。不在本地跑 e2e。
5. 提交 → push → `gh pr create` → 等 CI 五项（verify / db-test / e2e-test / sw-e2e / collab-e2e）全绿 → `gh pr merge --squash --delete-branch` → 本地切回 master 并 pull；确认远端特性分支已删。不 force push、不直推 master。每步追加 PROGRESS.md。CI 失败就看日志修复再普通 push；无关 flake 可 `gh run rerun --failed` 一次。切分支被本地 PROGRESS.md 卡住：先 stash 本文件，最后 stash pop。
6. **合并后不要再开只改 PROGRESS.md 的文档 PR**：最终状态写本地 PROGRESS.md（保持未提交），然后**退出进程**。

## 完成定义
- PR 已 squash 合并进 master，本地 master 已同步，远端分支已删，进程已退出。
- 内嵌数据库块写失败有可见错误（error 条和/或 toast），不再 `catch { /* ignore */ }` / 静默乐观成功；`!res.ok` 按失败处理。
- 未改勿做清单文件；tsc / lint / vitest 全绿；CI 五项全绿。

## 额度/限流
若额度剩约 3% 或遇限流/配额报错：写 HANDOFF.md + PROMPT.md（已完成/未完成步骤、确切文件与命令）后退出。
