# 任务：文章详情页 reading_item resource_role 失败伪装成「只读协作者」（规划：五狗；执行：Kimi K3Max）

**执行 Agent：Kimi（`kimi-code/k3` + thinking.effort=max，即 K3Max）**。Codex 约到 2026-10-22 前不可用。难度：小补丁（一个纯函数 + library/[id] 角色接线 + ResourceShareDialog 一个可选提示）。

仓库 `/Users/k/Documents/ZCode/Organize`，基线 master `f526992`（#433 shared-notes-role-load-honesty 已由 Kimi K3Max 合并）。只做下面这件事，不要扩大范围。

## 背景
`docs/design/migration-plan.md` 测试矩阵「data & network」：失败可重试、不假装成功、状态配文字。#433 修了「与我共享」列表里 resource_role 失败伪装「仅查看」。规划方核查发现文章详情页还有同型问题：

1. **属实（请复核）**。`apps/web/app/(main)/library/[id]/page.tsx` 约 315–338 行的角色判定 effect：非属主时 `const { data: role } = await supabase.rpc("resource_role", { p_resource_type: "reading_item", ... })` **只取 data、忽略 error**，也没有 try/catch；`setReadingRole(isCollabRole(role) ? role : "viewer")`。RPC 失败时角色静默变成 `viewer`，约 1628–1634 行把它传给 `ResourceShareDialog` 的 `myRole`，对话框按协作者只读说明显示——**把「权限没查到」伪装成「你只是只读协作者」**，用户没有任何提示也无法重试；rpc 抛异常则是未处理的 promise rejection。
2. 前端兜底为 viewer（宁可只读）是安全设计，**保留**；只是 UI 要诚实标出「权限未加载」并可重试。
3. **不在本任务**：`notes/[id]/page.tsx` 的 `resolveCollabRole`（笔记页同型问题，后续另开）、`readingRole ?? "owner"` 的加载中默认值（后续另开，本任务不改）、`useSharedNotes`/`shared/page.tsx`（#433 已修）、`/api/share*`、e2e、`globals.css`、`lib/collab/roles.ts`、mock-client。

## 目标
1. **新增纯函数**：`apps/web/lib/share/resource-role-load.ts` + `resource-role-load.test.ts`（风格参照 `lib/share/shared-notes-role-load.ts`）。
   - 常量 `RESOURCE_ROLE_LOAD_ERROR_MESSAGE = "你的权限未加载，暂按只读显示，请重试"`（或等价中文）。
   - `resolveResourceRole({ data, error })` → `{ role: CollabRole; unverified: boolean }`：
     - 成功（`error` 假值且 `isCollabRole(data)`）→ `{ role: data, unverified: false }`。
     - 失败（`error` 真值，或 data 非有效 CollabRole，含 null/undefined）→ `{ role: "viewer", unverified: true }`。
   - 可直接复用 #433 的 `resolveSharedNoteRole` 思路，但**不要改** `shared-notes-role-load.ts`。
   - 单测至少 5 个：owner/editor/viewer 成功原样；error 真值 → viewer+unverified；data null 无 error → unverified；非法字符串 → unverified；error 为异常对象 → unverified。
2. **页面改动**（仅 `apps/web/app/(main)/library/[id]/page.tsx` 的角色判定）：
   - 新增 state `readingRoleUnverified: boolean`（初始 false）与一个重试计数（如 `roleLoadAttempt`），角色 effect 依赖它。
   - 非属主分支：rpc 用 try/catch 包住并读取 `error`，经 `resolveResourceRole` 收敛；抛错按 `{ data: null, error: e }` 处理。`setReadingRole(result.role)`、`setReadingRoleUnverified(result.unverified)`。属主分支设 unverified=false。
   - 新增 `retryLoadReadingRole` 回调（递增计数）。
   - 传给 `ResourceShareDialog`：`roleUnverified={readingRoleUnverified}`、`onRetryRole={retryLoadReadingRole}`。`myRole={readingRole ?? "owner"}` **保持不变**。
3. **对话框改动**（仅 `apps/web/components/share/resource-share-dialog.tsx`）：
   - Props 新增可选 `roleUnverified?: boolean`、`onRetryRole?: () => void`（默认 false/undefined，笔记页调用处不用改）。
   - `roleUnverified` 为真时，在 DialogDescription 下方显示 `role="alert"` 提示行，文案用 `RESOURCE_ROLE_LOAD_ERROR_MESSAGE`；若传了 `onRetryRole` 显示「重试」按钮调用它。样式照抄该文件或 shared/page.tsx 现有错误提示行（少量 Tailwind）。为假时渲染与现在完全一致。
   - 不改 owner/协作者分支的其它逻辑。
4. **勿做**：不改 notes/[id]、`readingRole ?? "owner"`、shared-notes-role-load.ts、use-shared-notes.ts、roles.ts、mock-client、e2e、globals.css；不新增依赖；不做组件渲染测试。若现有单测/类型因新 prop 报错，只做最小补齐。

## 执行步骤（按顺序）
1. `git checkout master && git pull origin master`（osxkeychain 挂起就用 `git -c 'credential.helper=!gh auth git-credential' pull origin master`），确认 HEAD 为 `f526992` 或更新；`git checkout -b fix/library-reading-role-load-honesty`。**提交时只 add 本任务业务文件与本目录 PROGRESS.md**；其它未跟踪 `docs/handoff/*` 及别的目录未提交的 PROGRESS.md 改动保持不动。
2. 核对背景 1 是否属实，写入 PROGRESS.md。若已修好则说明并停止。
3. 新增 helper + 单测；再改页面与对话框。
4. 本地验证（仓库根目录）：
   - `corepack pnpm -C apps/web exec tsc --noEmit`
   - `corepack pnpm -C apps/web lint`
   - `corepack pnpm -C apps/web exec vitest run`（全量）
   记录退出码与 vitest 数（基线 **2223 passed / 2 skipped**，应至少 +5）。不在本地跑 e2e。
5. 提交 → push → `gh pr create` → 等 CI 五项（verify / db-test / e2e-test / sw-e2e / collab-e2e）全绿 → `gh pr merge --squash --delete-branch` → 本地切回 master 并 pull；确认远端特性分支已删（未删就 `git push origin --delete fix/library-reading-role-load-honesty`）。不 force push、不直推 master。每步追加 PROGRESS.md。CI 失败就看日志修复再普通 push；同一失败修两次仍不行写 HANDOFF.md 退出。gh 偶发 EOF 间隔重试。切分支被本地 PROGRESS.md 卡住：先 stash 本文件，最后 stash pop。
6. **合并后不要再开只改 PROGRESS.md 的文档 PR**：最终状态写本地 PROGRESS.md（保持未提交），然后**退出进程**。

## 完成定义
- PR 已 squash 合并进 master，本地 master 已同步，远端分支已删，进程已退出。
- reading_item resource_role 失败不再静默伪装只读协作者：对话框有 role="alert" 提示 + 重试；安全兜底仍为 viewer；rpc 抛错不再是未处理 rejection。
- 新增纯函数 + 单测；未改勿做清单里的文件。
- tsc / lint / vitest 全绿；CI 五项全绿。

## 额度/限流
若额度剩约 3% 或遇限流/配额报错：写 HANDOFF.md + PROMPT.md（已完成/未完成步骤、确切文件与命令）后退出。
