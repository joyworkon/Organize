# 分组条消费 loadError：加载失败有内联错误态

任务：笔记列表页在分组加载失败（`loadError` 非空）时于 `NoteGroupsBar` 附近展示中文内联错误 + 可点「重试」（调 hook 的 `reload`）；成功或表缺失退化时不显示。侧栏可选消费一行小错误文案。不改 toast 去重 / 拖放 / 自动归组 / DB。

## 进度

### 步骤 1 ✅ 同步与建分支
- master 已同步，HEAD = `43f1431`（与任务基线一致）。
- 已建分支 `fix/note-groups-bar-load-error`。

### 步骤 2 ✅ 现状调研（当前失败时用户能看到什么）
- `apps/web/hooks/use-note-groups.ts`：reload 失败时保留旧 groups/membership（`nextGroupsStateAfterLoad`），设 `loadError`（表缺失 PGRST205/42P01 时保持 null，走空态退化）；在线时经 `announceLoadFailure` 弹 destructive toast（模块级 5s 冷却去重，侧栏与笔记页两份 hook 实例共享）。返回值已暴露 `loadError` 与 `reload`。
- `apps/web/app/(main)/notes/page.tsx:610`：`useNoteGroups()` 只解构 `{ userId: groupsUserId, groups, membership }` —— **`loadError`/`reload` 完全未被消费**。页面自己的 `loadError` state（第 96 行）是笔记列表的失败态，与分组无关。失败时用户只能看到一条会消失的 toast；分组条旁没有持久提示，也没有就地重试入口。
- `apps/web/components/layout/sidebar.tsx:751`：`SidebarGroupedNotes` 同样只解构 `{ supabase, userId, groups, membership }`，未消费 `loadError`；侧栏静默显示旧分组（或退化平铺树）。
- `apps/web/components/notes/note-groups-bar.tsx`：纯展示组件，无 error 相关 props。
- 密度参照：任务页「旧数据+失败」横幅（`tasks/page.tsx:1219-1224`）= `rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2` + 一行 `text-xs text-destructive` + ghost 小号「重试」。本页 `createError` 块用 `rounded-md bg-destructive/10 p-3 text-sm text-destructive`。
- 离线约定：本仓库失败提示统一「离线由顶栏离线角标表达」（hook 的 toast 门控 `isOnline()`、笔记列表 loadError 门控同）。内联错误条沿用同一门控。

### 步骤 3 ✅ 实现
- `apps/web/lib/notes/groups.ts`：新增纯函数 `shouldShowGroupsLoadError(loadError, online)`（`loadError !== null && online`），把「离线不叠横幅、由顶栏角标表达」的决策固化为可单测单元；表缺失时 hook 的 loadError 保持 null，天然不显示。
- `apps/web/app/(main)/notes/page.tsx`：
  - 解构改为 `{ userId: groupsUserId, groups, membership, loadError: groupsLoadError, reload: reloadGroups }`，避开页面自己「笔记列表」的 `loadError` state 遮蔽（代码注释说明两者语义）。
  - `NoteGroupsBar` 正下方渲染错误条（对齐任务页「旧数据+失败」横幅密度）：`rounded-lg border-destructive/40 bg-destructive/5 px-3 py-2` + `role="alert"`；标题行「分组加载失败」（有旧分组时追加「，当前显示的是上次内容」）+ 第二行 11px muted 原因（truncate）+ ghost 小号「重试」→ `void reloadGroups()`。不弹第二套 toast（hook 内已有，含 5s 去重）。
- `apps/web/components/layout/sidebar.tsx`：`SidebarGroupedNotes` 解构 `loadError: groupsLoadError` + `useOnlineStatus()`，一行 `text-[11px] text-destructive`「分组加载失败」（`role="alert"`）在分组区顶部与空态退化平铺分支都渲染；不加按钮、不改布局结构。

### 步骤 4 ✅ 单测
- `apps/web/lib/notes/groups.test.ts` 新增 `shouldShowGroupsLoadError` 用例（在线+有文案才显示；离线 / null 均不显示）。

### 步骤 5 ✅ 本地验证（退出码）
- `corepack pnpm -C apps/web exec tsc --noEmit` → 0
- `corepack pnpm -C apps/web lint` → 0（No ESLint warnings or errors）
- `corepack pnpm -C apps/web exec vitest run` → 0（Test Files 233 passed | 1 skipped；Tests 1767 passed | 2 skipped；window.focus 报错为通知测试既有噪音）

## 当前分支/提交
- 已合并：PR #356 squash 为 master `818bd7f`（原分支提交 `35afe1c`），本地/远程特性分支均已删除，master 已同步。

## 下一步
- 无。任务收口完成；本目录保留作执行记录。
