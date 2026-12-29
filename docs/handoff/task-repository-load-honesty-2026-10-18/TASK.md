# 任务：任务仓库 useTaskRepository 加载失败被伪装成「没有任务 / 没有清单」（规划：五狗；执行：Kimi K3Max）

**执行 Agent：Kimi（`kimi-code/k3` + thinking.effort=max，即 K3Max）**。Codex 约到 2026-10-22 前不可用。难度：小补丁（一个纯函数 + repository 接线 + 两处消费 UI）。

仓库 `/Users/k/Documents/ZCode/Organize`，基线 master `26f9549`（#416 sidebar-collab-presence-load-honesty 已由 Kimi K3Max 合并）。只做下面这件事，不要扩大范围。

## 背景
`docs/design/migration-plan.md` 测试矩阵「data & network」：失败可重试、不假装成功、状态配文字。任务工作台主页 `apps/web/app/(main)/tasks/page.tsx` 已通过 `fetchTaskWorkspace` 有 `loadError` + 重试（#388 一带及后续）；但侧栏 / 导航菜单共用的 **`useTaskRepository`** 仍失败静默。

规划方核查（基线 `26f9549`，`apps/web/lib/tasks/repository.ts`）：

1. **属实（fetchAll）**。约 44–91 行：`Promise.all` 拉 `tasks` / `task_lists` / `task_tags` / `tags` / `list_trashed_tasks`；解构时**只取 `data`，完全丢弃 `error`**。失败时 `data` 为 null → `(tasksData || [])` / `(listsData || [])` → 空数组。
2. **后果**：
   - `apps/web/components/tasks/task-navigation-menu.tsx` 约 157–161 行：`!loading && lists.length === 0` → 「还没有清单」；任务计数也会变成 0。
   - `apps/web/components/layout/sidebar.tsx` 约 141、590–600 行：展开待办子树时 `TaskSidebar` 拿到空 `lists`/`tasks`，计数全 0、清单行消失——**伪装成用户没有任何任务/清单**。
3. **已诚实的对照**：`tasks/page.tsx` 主列表已有 `loadError` 空态 + 有快照时的「刷新失败」条；**本任务不要改** `tasks/page.tsx` / `fetchTaskWorkspace` / `lib/tasks/workspace.ts`。
4. **合法空**：查询**成功**且真正 empty 时仍显示「还没有清单」——产品语义，不要改。
5. **次要查询**：`task_tags` / `tags` / `list_trashed_tasks` 失败不应阻塞主列表（与 `fetchTaskWorkspace` 的 warnings 精神一致）；主失败判定以 **`tasks` 与 `task_lists` 两路**为准——任一路 `error` 或 `data === null` 即主失败。

## 目标
1. **纯函数**（新建 `apps/web/lib/tasks/repository-load.ts` + `repository-load.test.ts`）：
   - 导出常量 `TASK_REPOSITORY_LOAD_ERROR_MESSAGE = "任务列表加载失败"`（UI 提示用）。
   - 导出类型 `TaskRepositoryLoadPlan = { tasks: TaskWithTags[]; lists: TaskList[]; loadError: string | null }`（`TaskWithTags` / `TaskList` 从 `@organize/shared` 导入）。
   - 导出 `nextTaskRepositoryAfterLoad({ previousTasks, previousLists, tasks, lists })`：
     - `tasks` / `lists` 各为 `{ data: T[] | null; error: { message?: string } | null }`。
     - **主失败**（任一路 `error` 非空或 `data === null`）→ `{ tasks: previousTasks, lists: previousLists, loadError: message || TASK_REPOSITORY_LOAD_ERROR_MESSAGE }`（**同引用保留** previous，便于 React 跳过重渲染）。
     - **两侧都成功** → `{ tasks: tasks.data, lists: lists.data, loadError: null }`（允许空数组）。
   - 单测至少 5 个：双侧成功替换并清错；tasks 失败保留 previous（`toBe`）；lists 失败保留 previous；双侧成功空数组合法（loadError null）；失败时 loadError 透传 / 默认文案。
2. **`useTaskRepository`**（`apps/web/lib/tasks/repository.ts`）：
   - 新增 `loadError: string | null` state；return 里导出 `loadError`（`refetch` 已有，可作重试）。
   - `fetchAll`：对 `tasks` / `task_lists` 两路保留完整 `{ data, error }`，交给纯函数；用返回的 `tasks`/`lists`/`loadError` 更新 state。
   - 成功时照旧拼 tags / 合并 trashed（次要查询失败：tags 当空 map、trashed 当 `[]`，**不要**因此把主 loadError 设失败；可在 PROGRESS 记一行）。
   - 主失败时**禁止**再 `setTasks([])` / `setLists([])` 覆盖上次成功快照；`snapshotRef` 仅在主成功时更新为新的 tasksWithTags（不含 trashed 合并策略与现逻辑一致即可）。
   - 未登录早退：保持现状（return，finally 关 loading）；不要为此新造错误态。
3. **消费 UI**（只改这两处展示，不改 CRUD）：
   - `task-navigation-menu.tsx`：解构 `loadError`；当 `loadError && lists.length === 0` 时显示错误文案（可用常量）+「重试」调 `refetch`，**不要**显示「还没有清单」；`loadError && lists.length > 0` 时在清单区上方加一行紧凑提示 + 重试；真·成功空才「还没有清单」。
   - `sidebar.tsx`：解构 `loadError`；在待办展开的 `TaskSidebar` 上方（或紧贴子树）当 `loadError` 时显示一行 `text-xs text-destructive`（或 muted）+「重试」调 `refetchTasks`；不要改笔记树 / 协作 presence / 其它 sidebar 段。
4. **勿做**：不改 `tasks/page.tsx`、`workspace.ts`、`TaskSidebar` 的计数/选中逻辑（除非为传 `loadError` 必须加可选 prop——**优先在 sidebar 外包一层提示，避免改 TaskSidebar**）；不改 create/update/delete list、原子更新、离线队列；不改 e2e、API、globals.css；不新增依赖；不做组件渲染测试（只测纯函数）。

## 执行步骤（按顺序）
1. `git checkout master && git pull origin master`（osxkeychain 挂起用 `git -c 'credential.helper=!gh auth git-credential' pull origin master`），确认 HEAD 为 `26f9549` 或更新；`git checkout -b fix/task-repository-load-honesty`。提交只 add 本任务业务文件与本目录 PROGRESS.md。
2. 核对背景 1–5，写入 PROGRESS.md。若已修好则说明并停止。
3. 新建纯函数 + 单测；再改 `repository.ts`、`task-navigation-menu.tsx`、`sidebar.tsx`。
4. 本地验证（仓库根）：
   - `corepack pnpm -C apps/web exec tsc --noEmit`
   - `corepack pnpm -C apps/web lint`
   - `corepack pnpm -C apps/web exec vitest run`（全量）
   记录退出码与 vitest 通过数（基线 **2121 passed / 2 skipped**，本任务应至少 +5）。不跑 e2e。
5. 提交 → push → `gh pr create` → 等 CI 五项（verify / db-test / e2e-test / sw-e2e / collab-e2e）全绿 → `gh pr merge --squash --delete-branch` → 本地切 master 并 pull。不 force push、不直推 master。合并时 PROGRESS.md 卡住就 stash → 切 master → pop；远端分支没删就 `git push origin --delete <分支>`。
6. **合并后不要开只改 PROGRESS.md 的文档 PR**；最终状态写本地 PROGRESS.md 后**退出进程**。

## 完成定义
- PR 已 squash 合并进 master，本地 master 已同步，进程已退出。
- `useTaskRepository` 主查询失败不再清空成假空；导航菜单 / 侧栏有提示 + 重试；成功 empty 仍「还没有清单」。
- 纯函数 + ≥5 单测；未改勿做清单文件。
- tsc / lint / vitest 全绿；CI 五项全绿。

## 额度/限流
若额度剩约 3% 或遇限流/配额报错：写 HANDOFF.md + PROMPT.md（含已完成/未完成步骤、确切文件与命令）后退出，不要硬撑。
