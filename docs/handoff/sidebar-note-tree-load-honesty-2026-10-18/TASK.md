# 任务：侧边栏「笔记」树加载失败被静默吞成「还没有笔记」（规划：五狗；执行：ZCode）

仓库 /Users/k/Documents/ZCode/Organize，基线 master `f5f8020`（#400 稍后读分段计数已合并）。只做下面这件事，不要扩大范围。

## 背景
`docs/design/migration-plan.md` 测试矩阵「data & network」：失败可重试、不假装成功、状态配文字。#381–#400 已修完同类问题。笔记详情页/笔记首页的整库笔记树已由 `lib/notes/note-tree-load.ts`（#381）诚实处理，但**侧边栏**的笔记树还没处理。

规划方核查（基线 `f5f8020`，`apps/web/components/layout/sidebar.tsx`，991 行）：

1. **加载函数**（约 171–199 行 `loadNoteTree`）：`const { data } = await supabase.from("notes").select("id, title, icon, parent_note_id, updated_at, is_pinned")...` 只取 `data`、丢掉 `error`，然后 `buildNoteTree((data || []).map(...))` 直接 `setNoteTree(...)`。查询失败时树被覆盖成空数组。
2. 渲染（约 650–664 行）：`notesLoading && noteTree.length === 0` 才显示「加载笔记...」，否则渲染 `<SidebarGroupedNotes nodes={noteTree} …>`，空树最终落到 `SidebarNoteTree` 的 `emptyText = "还没有笔记"`（约 872/969 行）。也就是失败时用户会看到「还没有笔记」——在撒谎。
3. `loadNoteTree` 在展开笔记区、路由变化、`organize:notes-changed` 事件时被调用（约 201–212 行）——这些调用点**不要改**。

## 目标
1. **新增纯函数**（建议路径）：`apps/web/lib/layout/sidebar-note-tree-load.ts` + `sidebar-note-tree-load.test.ts`（目录不存在就新建；**不要改** `lib/notes/note-tree-load.ts`，它的行形状没有 `is_pinned`，且被详情页/首页使用）。
   - `SidebarNoteRow` 类型：`{ id; title: string | null; icon: string | null; parent_note_id: string | null; updated_at: string; is_pinned?: boolean | null }`。
   - `nextSidebarNoteTreeAfterLoad({ previous, data, error })`，泛型或直接返回映射后的行数组均可，推荐：返回 `{ rows: SidebarNoteItem[] | null; loadError: string | null }`：
     - 成功（`error` 为假值）→ `rows` = `(data ?? [])` 按现有行内 map 完全一致地映射（`title || null`、`icon || null`、`parent_note_id || null`、`updated_at`、`is_pinned: !!is_pinned`），`loadError = null`；
     - 失败 → `rows = previous`（同引用；`previous` 为 null 表示从未成功加载过），`loadError` = `SIDEBAR_NOTE_TREE_LOAD_ERROR_MESSAGE`（如 `"笔记加载失败"`）。
   - 单测至少 4 个：成功映射字段与旧行为一致（含 null/空串标题、`is_pinned` 缺省为 false）；成功且 data 为 null → 空数组；失败且有 previous → 同引用 + 错误文案；失败且 previous 为 null → rows 为 null。
2. **组件改动**（仅 `sidebar.tsx`）：
   - 新增 `noteTreeError` state；`loadNoteTree` 解构 `{ data, error }`，用纯函数决定：成功时 `setNoteTree(buildNoteTree(rows))` 并清错；失败时**不覆盖** noteTree（保留上次成功的树），只 `setNoteTreeError(...)`。用一个 ref 或 state 记住「是否成功加载过」即可，实现从简。
   - 渲染：`noteTreeError` 非空且当前树为空时，不渲染「还没有笔记」，改为一行小字提示（`text-sm text-muted-foreground`，`role="alert"`，内容为错误文案）+ 一个「重试」文字按钮（调用 `loadNoteTree()`）；`noteTreeError` 非空但树非空时，保留旧树，在树下方加一行同样的小字提示 + 重试按钮。加载中逻辑保持不变。
   - 样式只用少量 Tailwind；**不改 `globals.css`**；不加 toast。
3. **勿做**：不改 `loadNoteTree` 的调用点 / 事件监听、`SidebarNoteTree` 与 `SidebarGroupedNotes` 的内部逻辑（除非为插入提示行必须的最小改动）、最近笔记 / 收藏 / 任务侧栏 / 标签区、`lib/notes/note-tree-load.ts`、`buildNoteTree`、API、e2e 文件；不重构侧边栏布局。

## 执行步骤（按顺序，一步做完再做下一步）
1. `git checkout master && git pull origin master`（osxkeychain 挂起就用 `git -c 'credential.helper=!gh auth git-credential' pull origin master`），确认 HEAD 为 `f5f8020` 或更新；`git checkout -b fix/sidebar-note-tree-load-honesty`。**提交时只 add 本任务业务文件与本目录 PROGRESS.md**；其它未跟踪 `docs/handoff/*` 保持未跟踪。
2. 核对背景 1–3 是否属实，结果写入 PROGRESS.md。若已修好则说明并停止。
3. 新增 `lib/layout/sidebar-note-tree-load.ts` + 单测；再改 `sidebar.tsx` 接线。
4. 本地验证（仓库根目录）：
   - `corepack pnpm -C apps/web exec tsc --noEmit`
   - `corepack pnpm -C apps/web lint`
   - `corepack pnpm -C apps/web exec vitest run`（全量）
   记录退出码与 vitest 通过数（基线 **2024 passed / 2 skipped**，本任务应至少 +4）。不在本地跑 e2e。若发现 e2e 断言依赖侧边栏「还没有笔记」文案，先在 PROGRESS.md 记下（成功时的空态文案不变，一般不受影响）。
5. 提交 → push → `gh pr create` → 等 CI 五项（verify / db-test / e2e-test / sw-e2e / collab-e2e）全绿 → `gh pr merge --squash --delete-branch` → 本地切回 master 并 pull。不 force push、不直推 master。每步追加 PROGRESS.md。CI 若失败：看日志修复后再推（普通 push），同一失败修两次仍不行就写 HANDOFF.md 退出。gh/GitHub API 偶发 EOF 属网络抖动，间隔重试即可。
6. **合并后不要再开只改 PROGRESS.md 的文档 PR**：合并后的最终状态写进本地 PROGRESS.md 即可（保持未提交），然后退出进程。

## 完成定义
- PR 已 squash 合并进 master，本地 master 已同步，进程已退出。
- 侧边栏笔记树查询失败不再显示「还没有笔记」：从未成功时显示错误提示 + 重试；曾成功时保留旧树并提示。
- 新增纯函数 + 单测；未改调用点 / 其它侧栏区块 / note-tree-load.ts / API / e2e / globals.css。
- tsc / lint / vitest 全绿；CI 五项全绿。

## 额度/限流
若额度剩约 3% 或遇限流/配额报错：写 HANDOFF.md + PROMPT.md（含已完成步骤、未完成步骤、确切文件与命令）后退出，不要硬撑。
