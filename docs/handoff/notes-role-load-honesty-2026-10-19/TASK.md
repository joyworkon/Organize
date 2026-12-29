# 任务：笔记详情页 note resource_role 失败伪装成「只读协作者」（规划：五狗；执行：Kimi K3Max）

**执行 Agent：Kimi（`kimi-code/k3` + thinking.effort=max，即 K3Max）**。Codex 约到 2026-10-22 前不可用。难度：小补丁（复用已有 `resolveResourceRole` + notes/[id] 角色接线；对话框 props 已由 #434 就绪）。

仓库 `/Users/k/Documents/ZCode/Organize`，基线 master `8e969d5`（#434 library-reading-role-load-honesty 已由 Kimi K3Max 合并）。只做下面这件事，不要扩大范围。

## 背景
`docs/design/migration-plan.md` 测试矩阵「data & network」：失败可重试、不假装成功、状态配文字。#433/#434 分别修了「与我共享」列表与文章详情页的 resource_role 失败伪装。规划方核查发现笔记详情页还有同型问题：

1. **属实（请复核）**。`apps/web/app/(main)/notes/[id]/page.tsx` 约 361–372 行的 `resolveCollabRole`：`const { data: role } = await supabase.rpc("resource_role", { p_resource_type: "note", ... })` **只取 data、忽略 error**，也没有 try/catch；非法/空结果一律返回 `"viewer"`。约 414 行在非属主加载路径调用它；约 1864 行 `ResourceShareDialog` 的 `myRole={noteRole ?? "owner"}`——RPC 失败时角色静默变成 viewer，对话框按协作者只读说明显示，**把「权限没查到」伪装成「你只是只读协作者」**；rpc 抛异常则是未处理的 promise rejection。
2. 前端兜底为 viewer（宁可只读）是安全设计，**保留**；只是 UI 要诚实标出「权限未加载」并可重试。
3. **#434 已交付可复用件**（本任务不要重写）：
   - `apps/web/lib/share/resource-role-load.ts`：`RESOURCE_ROLE_LOAD_ERROR_MESSAGE` + `resolveResourceRole`
   - `ResourceShareDialog` 已支持可选 `roleUnverified` / `onRetryRole`（为真时 role="alert" + 重试）
4. **不在本任务**：`noteRole ?? "owner"` / `readingRole ?? "owner"` 的加载中默认值（后续另开）、library/[id]（#434 已修）、shared notes（#433 已修）、`/api/share*`、e2e、`globals.css`、`lib/collab/roles.ts`、mock-client、重写 resource-role-load.ts。

## 目标
1. **复用** `resolveResourceRole`（从 `@/lib/share/resource-role-load` 导入），**不要**新建第二个 helper，**不要**改 `resource-role-load.ts` 的对外 API（若单测因本任务间接失败再最小补齐，优先不改 helper）。
2. **仅改** `apps/web/app/(main)/notes/[id]/page.tsx`：
   - 新增 state `noteRoleUnverified: boolean`（初始 false）。切换笔记 / 开始 loadNote 时与 `setNoteRole(null)` 一并清成 false。
   - 改造 `resolveCollabRole`：rpc 用 try/catch 包住并读取 `error`，经 `resolveResourceRole` 收敛；返回 `{ role, unverified }`（或等价），调用方 `setNoteRole` + `setNoteRoleUnverified`。属主分支设 unverified=false。抛错按 `{ data: null, error: e }` 处理。
   - 新增 `retryLoadNoteRole`：在已知 `noteId` 且当前非属主（或 noteRole 已是协作者态）时，单独再调一次 resource_role（同样经 resolveResourceRole），更新 role/unverified；**不要**为了重试整页重载笔记（避免丢未保存编辑）。若实现上必须 bump 计数触发 effect，也只重跑角色判定，不重置正文。
   - 传给 `ResourceShareDialog`：`roleUnverified={noteRoleUnverified}`、`onRetryRole={retryLoadNoteRole}`。`myRole={noteRole ?? "owner"}` **保持不变**。
3. **不要改** `resource-share-dialog.tsx`（props 已就绪）。其它调用点不动。
4. **单测**：本任务以接线为主。若你改了纯函数签名才需要补测；否则不必新增组件渲染测试。本地仍跑全量 vitest。
5. **勿做**：不改 library/[id]、shared-notes-*、resource-role-load.ts API、roles.ts、mock-client、e2e、globals.css；不新增依赖；不做 `noteRole ?? "owner"` 默认值改造。

## 执行步骤（按顺序）
1. `git checkout master && git pull origin master`（osxkeychain 挂起就用 `git -c 'credential.helper=!gh auth git-credential' pull origin master`），确认 HEAD 为 `8e969d5` 或更新；`git checkout -b fix/notes-role-load-honesty`。**提交时只 add 本任务业务文件与本目录 PROGRESS.md**；其它未跟踪 `docs/handoff/*` 及别的目录未提交的 PROGRESS.md 改动保持不动。
2. 核对背景 1 是否属实，写入 PROGRESS.md。若已修好则说明并停止。
3. 改 notes/[id]/page.tsx（复用 resolveResourceRole + 对话框已有 props）。
4. 本地验证（仓库根目录）：
   - `corepack pnpm -C apps/web exec tsc --noEmit`
   - `corepack pnpm -C apps/web lint`
   - `corepack pnpm -C apps/web exec vitest run`（全量）
   记录退出码与 vitest 数（基线 **2232 passed / 2 skipped**）。不在本地跑 e2e。
5. 提交 → push → `gh pr create` → 等 CI 五项（verify / db-test / e2e-test / sw-e2e / collab-e2e）全绿 → `gh pr merge --squash --delete-branch` → 本地切回 master 并 pull；确认远端特性分支已删（未删就 `git push origin --delete fix/notes-role-load-honesty`）。不 force push、不直推 master。每步追加 PROGRESS.md。CI 失败就看日志修复再普通 push；同一失败修两次仍不行写 HANDOFF.md 退出。gh 偶发 EOF 间隔重试。切分支被本地 PROGRESS.md 卡住：先 stash 本文件，最后 stash pop。
6. **合并后不要再开只改 PROGRESS.md 的文档 PR**：最终状态写本地 PROGRESS.md（保持未提交），然后**退出进程**。

## 完成定义
- PR 已 squash 合并进 master，本地 master 已同步，远端分支已删，进程已退出。
- note resource_role 失败不再静默伪装只读协作者：对话框有 role="alert" 提示 + 重试；安全兜底仍为 viewer；rpc 抛错不再是未处理 rejection；重试不整页重载丢编辑。
- 复用 #434 helper/对话框；未改勿做清单里的文件。
- tsc / lint / vitest 全绿；CI 五项全绿。

## 额度/限流
若额度剩约 3% 或遇限流/配额报错：写 HANDOFF.md + PROMPT.md（已完成/未完成步骤、确切文件与命令）后退出。
