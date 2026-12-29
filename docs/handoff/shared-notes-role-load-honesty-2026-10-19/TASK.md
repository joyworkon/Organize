# 任务：「与我共享」resource_role 失败伪装成「仅查看」（规划：五狗；执行：Kimi K3Max）

**执行 Agent：Kimi（`kimi-code/k3` + thinking.effort=max，即 K3Max）**。Codex 约到 2026-10-22 前不可用。难度：小补丁（一个纯函数 + `useSharedNotes` 角色接线 + shared 页提示）。

仓库 `/Users/k/Documents/ZCode/Organize`，基线 master `090c36e`（#432 shared-notes-owner-names-load-honesty 已由 Kimi K3Max 合并）。只做下面这件事，不要扩大范围。

## 背景
`docs/design/migration-plan.md` 测试矩阵「data & network」：失败可重试、不假装成功、状态配文字。#431 修了「与我共享」主列表刷新失败，#432 修了属主姓名 user_profiles 失败。规划方核查发现同页还剩一处同型问题（#432 TASK 里注明「resource_role 逐条失败另开」）：

1. **属实**。`apps/web/hooks/use-shared-notes.ts` 的 `useSharedNotes`（约 76–86 行）：每行 `supabase.rpc("resource_role", ...)` 只取 `data`、**忽略 error**，`isCollabRole(role) ? role : "viewer"`。RPC 失败（或抛错）时角色静默变成 `viewer`，`apps/web/app/(main)/shared/page.tsx`（约 31 行 extra、约 115–116 行 Badge）显示 `collabRoleLabel("viewer")`——**把「权限没查到」伪装成「你只有查看权限」**；若某行 rpc 抛异常，还会让整个 `Promise.all` 失败、整页走主列表错误。
2. 前端兜底为 viewer（宁可只读）是安全设计，**保留**；只是 UI 要诚实标出「未加载」。笔记详情页自己会再调 resource_role 判权，本任务不碰。
3. **不在本任务**：`useHasSharedNotes`、user_profiles（#432 已修）、主 notes 查询（#431 已修）、notes/[id]、library/[id]、`/api/share/invite`、分享对话框、e2e、`globals.css`。

## 目标
1. **新增纯函数**：`apps/web/lib/share/shared-notes-role-load.ts` + `shared-notes-role-load.test.ts`（风格参照 `lib/share/shared-notes-owner-names-load.ts`）。
   - 常量 `SHARED_NOTES_ROLE_LOAD_ERROR_MESSAGE = "部分笔记的权限加载失败，请重试"`（或等价中文）。
   - 常量 `SHARED_NOTE_ROLE_UNVERIFIED_LABEL = "权限未加载"`。
   - `resolveSharedNoteRole({ data, error })` → `{ myRole: CollabRole; roleUnverified: boolean }`：
     - **成功**（`error` 假值且 `isCollabRole(data)`）→ `{ myRole: data, roleUnverified: false }`。
     - **失败**（`error` 真值，或 `data` 不是有效 CollabRole，含 null）→ `{ myRole: "viewer", roleUnverified: true }`（安全兜底保持只读）。
   - `sharedNotesRoleLoadError(items: { roleUnverified: boolean }[])` → 任一 `roleUnverified` 为真返回常量，否则 `null`（空数组返回 null）。
   - 单测至少 5 个：成功 owner/editor 原样；error 真值 → viewer+unverified；data null 无 error → unverified；非法字符串 → unverified；汇总函数有/无 unverified、空数组。
2. **Hook 改动**（仅 `useSharedNotes`；**不要**改 `useHasSharedNotes`）：
   - `SharedNoteItem` 新增 `roleUnverified: boolean`。
   - 每行 rpc 读取 `error`，并用 try/catch 包住**单行**调用：抛错时按 `resolveSharedNoteRole({ data: null, error: e })` 处理，**不要**让单行失败拖垮整个列表。
   - 新增 state `rolesError: string | null`，主查询成功时 = `sharedNotesRoleLoadError(assembled)`；rows 为空或未登录时清空；主查询失败路径（#431 逻辑）保持不变。hook 返回 `{ notes, loading, error, ownerNamesError, rolesError, refresh }`。
3. **页面改动**（仅 `apps/web/app/(main)/shared/page.tsx`）：
   - `rolesError` 且列表有内容时：列表上方 `role="alert"` 提示行 +「重试」（调 `refresh`），样式照抄现有 ownerNamesError 提示行；列表照常渲染。两条提示可同时出现。
   - `note.roleUnverified` 为真时：Badge 文案用 `SHARED_NOTE_ROLE_UNVERIFIED_LABEL`（variant 用 `outline` 或 `secondary` 均可），约 31 行 `extra` 里也用同一文案，不再显示「仅查看」等角色名；为假时保持原 `collabRoleLabel(note.myRole)`。
   - 只用少量 Tailwind；**不改 `globals.css`**。
4. **勿做**：不改 `useHasSharedNotes`、user_profiles 逻辑、`lib/collab/roles.ts`、mock-client、其它页面、e2e；不新增依赖；不做组件渲染测试。若有现有单测/类型因 `roleUnverified` 新字段报错，只做最小补齐。

## 执行步骤（按顺序）
1. `git checkout master && git pull origin master`（osxkeychain 挂起就用 `git -c 'credential.helper=!gh auth git-credential' pull origin master`），确认 HEAD 为 `090c36e` 或更新；`git checkout -b fix/shared-notes-role-load-honesty`。**提交时只 add 本任务业务文件与本目录 PROGRESS.md**；其它未跟踪 `docs/handoff/*` 及别的目录未提交的 PROGRESS.md 改动保持不动。
2. 核对背景 1 是否属实，写入 PROGRESS.md。若已修好则说明并停止。
3. 新增 helper + 单测；再改 hook 与页面。
4. 本地验证（仓库根目录）：
   - `corepack pnpm -C apps/web exec tsc --noEmit`
   - `corepack pnpm -C apps/web lint`
   - `corepack pnpm -C apps/web exec vitest run`（全量）
   记录退出码与 vitest 数（基线 **2213 passed / 2 skipped**，应至少 +5）。不在本地跑 e2e。
5. 提交 → push → `gh pr create` → 等 CI 五项（verify / db-test / e2e-test / sw-e2e / collab-e2e）全绿 → `gh pr merge --squash --delete-branch` → 本地切回 master 并 pull。不 force push、不直推 master。每步追加 PROGRESS.md。CI 失败就看日志修复再普通 push；同一失败修两次仍不行写 HANDOFF.md 退出。gh 偶发 EOF 间隔重试。切分支被本地 PROGRESS.md 卡住：先 stash 本文件，最后 stash pop。
6. **合并后不要再开只改 PROGRESS.md 的文档 PR**：最终状态写本地 PROGRESS.md（保持未提交），然后**退出进程**。

## 完成定义
- PR 已 squash 合并进 master，本地 master 已同步，进程已退出。
- resource_role 失败不再伪装「仅查看」：Badge/extra 显示「权限未加载」，有错误提示 + 重试；单行失败不拖垮整页；安全兜底仍为 viewer。
- 新增纯函数 + 单测；未改勿做清单里的文件。
- tsc / lint / vitest 全绿；CI 五项全绿。

## 额度/限流
若额度剩约 3% 或遇限流/配额报错：写 HANDOFF.md + PROMPT.md（已完成/未完成步骤、确切文件与命令）后退出。
