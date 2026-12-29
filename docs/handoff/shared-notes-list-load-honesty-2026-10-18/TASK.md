# 任务：「与我共享」列表刷新失败把旧列表藏掉（规划：五狗；执行：Kimi K3Max）

**执行 Agent：Kimi（`kimi-code/k3` + thinking.effort=max，即 K3Max）**。Codex 约到 2026-10-22 前不可用。难度：小补丁（一个纯函数 + `useSharedNotes` 接线 + shared 页失败 UI 保留旧列表）。

仓库 `/Users/k/Documents/ZCode/Organize`，基线 master `7b540cc`（#430 spaces-member-names-load-honesty 已由 Kimi K3Max 合并）。只做下面这件事，不要扩大范围。

## 背景
`docs/design/migration-plan.md` 测试矩阵「data & network」：失败可重试、不假装成功、状态配文字。#381–#430 已修完大量列表/对话框/侧栏/设置/分享/协作空间的同类问题。规划方核查发现**「与我共享」列表页**仍有一处不诚实：

1. **属实**。`apps/web/hooks/use-shared-notes.ts` 的 `useSharedNotes`：主 `notes` 查询失败时 `catch` 只 `setError(...)`、**不清空** `notes`（旧快照仍在 state），但 `apps/web/app/(main)/shared/page.tsx`（约 59–72 行）是 `error ? 整页错误块 : 空态/列表`——刷新失败时**整页只剩错误、把上次成功的共享笔记列表藏掉**。对照 #430 spaces 页与其它 load-honesty：有快照时保留列表 + 行内/顶栏错误 + 重试。
2. **属实（次要，本任务一并修）**。同 hook：成功路径没有经纯函数裁决；为便于单测与后续接线，抽出 `nextSharedNotesAfterLoad`，在失败时显式返回 previous + loadError，成功时替换并清错。
3. **不在本任务**：`useHasSharedNotes`（#416 侧栏 presence 已诚实）/ 属主 `user_profiles` 失败伪装（可另开任务）/ `resource_role` 逐条失败 / 笔记详情页协作只读 / e2e / `globals.css` / trash、collections 等同型问题（另开）。

## 目标
1. **新增纯函数**：`apps/web/lib/share/shared-notes-list-load.ts` + `shared-notes-list-load.test.ts`（`lib/share/` 已有 public-link / collaborator-* 等 load 助手）。
   - 常量 `SHARED_NOTES_LIST_LOAD_ERROR_MESSAGE = "共享笔记加载失败，请重试"`（或等价中文）。
   - `nextSharedNotesAfterLoad({ previousNotes, data, error })` → `{ notes: SharedNoteItem[]; loadError: string | null }`：
     - **成功**（`error` 假值且 `data !== null`）→ `notes = data`（允许空数组），`loadError = null`。
     - **失败**（`error` 真值或 `data === null`）→ `notes = previousNotes`，`loadError` = `error?.message?.trim()` 或回退常量。
   - 单测至少 5 个：成功替换清错；失败保留 previous + loadError；message 空白回退常量；`data: null` 无 error 也算失败；成功空数组是真空态无错。
   - `SharedNoteItem` 类型可从 hook 导入，或在 helper 里用泛型/`T[]`（推荐泛型 `nextSharedNotesAfterLoad<T>`，与其它 list-load 一致，避免循环依赖）。
2. **Hook 改动**（仅 `useSharedNotes`；**不要**改 `useHasSharedNotes`）：
   - 主查询与装配成功后，用 `nextSharedNotesAfterLoad({ previousNotes: notes 的 ref 快照, data: assembled, error: null })` 再 `setNotes` / `setError`；查询或装配抛错时用 `nextSharedNotesAfterLoad({ previousNotes, data: null, error })`（或等价）保证失败保留快照。
   - 用 `useRef` 存上次成功的 notes 快照；成功时同步 ref。
   - 未登录早退：清 notes / error 合理清空即可。
3. **页面改动**（仅 `apps/web/app/(main)/shared/page.tsx`）：
   - **主 `error` UI**：若 `notes.length > 0`，在列表上方显示 `role="alert"` 错误行 +「重试」（调 `refresh`），**仍渲染**原列表（及搜索过滤结果）；仅当 `notes.length === 0` 时保持现有整页错误空态 + 重试。
   - 样式只用少量 Tailwind；**不改 `globals.css`**。
4. **勿做**：不改 `useHasSharedNotes`、分享对话框、trash/collections 等同型页、e2e、其它页面；不新增依赖；不做组件渲染测试；不修 profiles/resource_role。

## 执行步骤（按顺序，一步做完再做下一步）
1. `git checkout master && git pull origin master`（osxkeychain 挂起就用 `git -c 'credential.helper=!gh auth git-credential' pull origin master`），确认 HEAD 为 `7b540cc` 或更新；`git checkout -b fix/shared-notes-list-load-honesty`。**提交时只 add 本任务业务文件与本目录 PROGRESS.md**；其它未跟踪 `docs/handoff/*` 以及别的目录里未提交的 PROGRESS.md 改动保持不动。
2. 核对背景 1–3 是否属实，结果写入 PROGRESS.md。若已修好则说明并停止。
3. 新增 `lib/share/shared-notes-list-load.ts` + 单测；再改 `use-shared-notes.ts` 与 `shared/page.tsx`。
4. 本地验证（仓库根目录）：
   - `corepack pnpm -C apps/web exec tsc --noEmit`
   - `corepack pnpm -C apps/web lint`
   - `corepack pnpm -C apps/web exec vitest run`（全量）
   记录退出码与 vitest 通过数（基线 **2202 passed / 2 skipped**，本任务应至少 +5）。不在本地跑 e2e。
5. 提交 → push → `gh pr create` → 等 CI 五项（verify / db-test / e2e-test / sw-e2e / collab-e2e）全绿 → `gh pr merge --squash --delete-branch` → 本地切回 master 并 pull。不 force push、不直推 master。每步追加 PROGRESS.md。CI 若失败：看日志修复后再推（普通 push），同一失败修两次仍不行就写 HANDOFF.md 退出。gh/GitHub API 偶发 EOF 属网络抖动，间隔重试即可。合并时若本地 PROGRESS.md 未提交改动卡住切分支：先 stash 本文件再切 master / 删分支，最后 stash pop。
6. **合并后不要再开只改 PROGRESS.md 的文档 PR**：合并后的最终状态写进本地 PROGRESS.md 即可（保持未提交），然后**退出进程**。

## 完成定义
- PR 已 squash 合并进 master，本地 master 已同步，进程已退出。
- 刷新失败且已有 notes 快照时保留列表 + 错误 + 重试，不再整页只剩错误块。
- 新增纯函数 + 单测；未改勿做清单里的文件。
- tsc / lint / vitest 全绿；CI 五项全绿。

## 额度/限流
若额度剩约 3% 或遇限流/配额报错：写 HANDOFF.md + PROMPT.md（含已完成步骤、未完成步骤、确切文件与命令）后退出，不要硬撑。
