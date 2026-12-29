# 任务：「与我共享」属主姓名 user_profiles 失败伪装成「来自 协作者」（规划：五狗；执行：Kimi K3Max）

**执行 Agent：Kimi（`kimi-code/k3` + thinking.effort=max，即 K3Max）**。Codex 约到 2026-10-22 前不可用。难度：小补丁（一个纯函数 + `useSharedNotes` 属主档案接线 + shared 页提示）。

仓库 `/Users/k/Documents/ZCode/Organize`，基线 master `8745407`（#431 shared-notes-list-load-honesty 已由 Kimi K3Max 合并）。只做下面这件事，不要扩大范围。

## 背景
`docs/design/migration-plan.md` 测试矩阵「data & network」：失败可重试、不假装成功、状态配文字。#430 已修 spaces 成员 `user_profiles` 失败伪装「未设置昵称」（`lib/collab/member-names-load.ts`），#431 已修「与我共享」主列表刷新失败。规划方核查发现同页仍有一处同型问题：

1. **属实**。`apps/web/hooks/use-shared-notes.ts` 的 `useSharedNotes`（约 85–92 行）：`supabase.from("user_profiles").select(...).in("id", ownerIds)` 只取 `data`、**忽略 error**；失败时 `profiles` 为空 Map，所有 `ownerName` / `ownerAvatarUrl` 变 `null`。`apps/web/app/(main)/shared/page.tsx`（约 108 行）显示 `来自 {note.ownerName || "协作者"}`——档案查询失败**伪装成「属主没设昵称」**，且把上次成功拿到的姓名/头像也冲掉。
2. **不在本任务**：`resource_role` 逐条失败（另开）、`useHasSharedNotes`、主 notes 查询（#431 已修）、trash/collections、e2e、`globals.css`。

## 目标
1. **新增纯函数**：`apps/web/lib/share/shared-notes-owner-names-load.ts` + `shared-notes-owner-names-load.test.ts`（风格参照 `lib/collab/member-names-load.ts`）。
   - 常量 `SHARED_NOTES_OWNER_NAMES_LOAD_ERROR_MESSAGE = "分享者姓名加载失败，请重试"`（或等价中文）。
   - `nextSharedNoteOwnerProfilesAfterLoad({ previousNotes, data, error })` → `{ profiles: Map<string, { display_name: string | null; avatar_url: string | null }>; loadError: string | null }`：
     - **成功**（`error` 假值且 `data !== null`）→ 用 `data` 建 Map，`loadError = null`。
     - **失败**（`error` 真值或 `data === null`）→ 从 `previousNotes`（`{ ownerId, ownerName, ownerAvatarUrl }[]`）回填 Map（同一 ownerId 取第一条非空值），`loadError` = `error.message.trim()` 或回退常量。
   - 单测至少 5 个：成功建 Map 清错；失败用 previousNotes 回填 + loadError；message 空白回退常量；`data: null` 无 error 也算失败；成功空数组是真空（Map 空、无错）。
2. **Hook 改动**（仅 `useSharedNotes`；**不要**改 `useHasSharedNotes`）：
   - 读取 `user_profiles` 的 `error`，经 `nextSharedNoteOwnerProfilesAfterLoad({ previousNotes: lastNotesRef.current, data, error })` 得到 profiles 与 `ownerNamesError`。
   - 新增 state `ownerNamesError: string | null`，并从 hook 返回（`{ notes, loading, error, ownerNamesError, refresh }`）。主查询失败路径（#431 的逻辑）保持不变；主查询成功时按本次结果更新 `ownerNamesError`；rows 为空时清空 `ownerNamesError`。
3. **页面改动**（仅 `apps/web/app/(main)/shared/page.tsx`）：
   - `ownerNamesError` 且列表有内容时：列表上方显示 `role="alert"` 提示行 +「重试」（调 `refresh`），列表照常渲染。
   - 某条 `ownerName` 为空且 `ownerNamesError` 存在时，不要显示「来自 协作者」，改显示「来自 分享者（姓名未加载）」或等价诚实文案；无错时保持原 `|| "协作者"` 回退。
   - 只用少量 Tailwind；**不改 `globals.css`**。
4. **勿做**：不改 `useHasSharedNotes`、resource_role、分享对话框、其它页面、e2e；不新增依赖；不做组件渲染测试。

## 执行步骤（按顺序）
1. `git checkout master && git pull origin master`（osxkeychain 挂起就用 `git -c 'credential.helper=!gh auth git-credential' pull origin master`），确认 HEAD 为 `8745407` 或更新；`git checkout -b fix/shared-notes-owner-names-load-honesty`。**提交时只 add 本任务业务文件与本目录 PROGRESS.md**；其它未跟踪 `docs/handoff/*` 及别的目录未提交的 PROGRESS.md 改动保持不动。
2. 核对背景 1 是否属实，写入 PROGRESS.md。若已修好则说明并停止。
3. 新增 helper + 单测；再改 hook 与页面。
4. 本地验证（仓库根目录）：
   - `corepack pnpm -C apps/web exec tsc --noEmit`
   - `corepack pnpm -C apps/web lint`
   - `corepack pnpm -C apps/web exec vitest run`（全量）
   记录退出码与 vitest 数（基线 **2207 passed / 2 skipped**，应至少 +5）。不在本地跑 e2e。
5. 提交 → push → `gh pr create` → 等 CI 五项（verify / db-test / e2e-test / sw-e2e / collab-e2e）全绿 → `gh pr merge --squash --delete-branch` → 本地切回 master 并 pull。不 force push、不直推 master。每步追加 PROGRESS.md。CI 失败就看日志修复再普通 push；同一失败修两次仍不行写 HANDOFF.md 退出。gh 偶发 EOF 间隔重试。切分支被本地 PROGRESS.md 卡住：先 stash 本文件，最后 stash pop。
6. **合并后不要再开只改 PROGRESS.md 的文档 PR**：最终状态写本地 PROGRESS.md（保持未提交），然后**退出进程**。

## 完成定义
- PR 已 squash 合并进 master，本地 master 已同步，进程已退出。
- user_profiles 失败不再伪装「来自 协作者」，保留上次已知姓名，并有错误提示 + 重试。
- 新增纯函数 + 单测；未改勿做清单里的文件。
- tsc / lint / vitest 全绿；CI 五项全绿。

## 额度/限流
若额度剩约 3% 或遇限流/配额报错：写 HANDOFF.md + PROMPT.md（已完成/未完成步骤、确切文件与命令）后退出。
