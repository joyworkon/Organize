# PROGRESS — 笔记分组加载失败不假装「全部未分组」

## 2026-10-16 步骤 1：同步与建分支 ✅
- `git checkout master && git pull origin master`：HEAD = `b6c6b3c`（#354），与任务基线一致。
- 已建分支 `fix/note-groups-load-honesty`。`docs/handoff/*` 保持未跟踪。

## 2026-10-16 步骤 2：读代码确认「失败时 UI 是否撒谎」 ✅

结论：**撒谎，且三处连锁**。

读过的文件：
- `apps/web/hooks/use-note-groups.ts`（全文 44 行）
- `apps/web/lib/notes/groups.ts` 的 `loadNoteGroups`（select 两张表，error 时 `throw new Error(message)`，丢失 PostgREST code）
- 消费方一：`apps/web/app/(main)/notes/page.tsx:610-632`（分组条/筛选/计数）
- 消费方二：`apps/web/components/layout/sidebar.tsx:751-782`（侧栏分组段落）

失败链条（catch 里 `setGroups([])` + `setMembership(new Map())`，任意异常都触发）：
1. 列表页 `NoteGroupsBar` 收到空 `groups` → 分组条消失；`groupKeyOf` 对所有笔记返回
   `UNGROUPED_KEY` → 「移到分组」对话框、拖放目标全部表现为未分组。
2. `page.tsx:614-619` 的 effect：`activeGroup` 指向的组不在（被清空的）`groups` 里 →
   用户当前分组筛选被静默重置为 "all"。
3. 侧栏 `sidebar.tsx:775`：`groups.length === 0` → 直接退回无分组树，分组段落整体消失。
4. 全程无任何错误提示——网络抖动 / RLS / 5xx / 超时都伪装成「用户没有任何分组」。

原始注释意图是「分组表不可用（未迁移等）时退化」，但实现没有区分「表缺失（可空态退化）」
与「瞬时失败（应保留旧值 + 提示）」；`loadNoteGroups` 抛错时丢掉了 `error.code`
（PGRST205 / 42P01），导致调用方只能拿到 message。

其他事实：
- `loaded` 目前在 finally 置 true（失败也算已加载）；两个消费方都不解构 `loaded`，语义可保持。
- `useNoteGroups` 只有两处消费（notes 页 + 侧栏），同页双挂载 → 失败 toast 需去重。
- mock 后端 `mock-data.ts` 有 `note_groups` 内存表，mock 下不触发缺失路径。
- 参照 #354 的 favorites 模式（`lib/notes/favorites-state.ts` 纯函数 + 页面接线：
  函数式 setState 保旧值 + 更新器外 toast + `isOnline()` 抑制离线误报）。

下一步：步骤 3——在 `lib/notes/groups.ts` 抽 `nextGroupsStateAfterLoad`（成功替换 /
失败保留旧值 / 从未成功才空态 + failed 标记）与 `isNoteGroupsTableMissing`（code+message
判定未迁移），`loadNoteGroups` 抛错保留 code；`use-note-groups.ts` 接线 + destructive
toast「分组加载失败」（模块级冷却去重双挂载，离线与未迁移不弹）。

## 2026-10-16 步骤 3+4：最小修复与单测 ✅（分支 fix/note-groups-load-honesty，未提交）

`apps/web/lib/notes/groups.ts`：
- 新增纯函数 `nextGroupsStateAfterLoad(previous, result)` → `NoteGroupsLoadPlan
  { groups, membership, failed, keptPrevious }`：成功整体替换；失败且有旧值 → 原样保留
  （keptPrevious，重设同引用 React 跳过重渲染）；从未成功过的失败 → 空态但 failed=true
  （与「成功且服务端无分组」区分开）。
- 新增 `isNoteGroupsTableMissing(error)`：code `PGRST205`/`42P01` 或文案
  /could not find the table|does not exist/i → 视为「094 未迁移」，沿用空态退化；
  permission denied / 网络错误等一律不算（不误杀）。
- `loadNoteGroups` 抛错改走 `throwPostgrestError`，保留 PostgREST/Postgres `code`
  （原来 `new Error(message)` 会丢 code，导致调用方只能靠文案猜）。

`apps/web/hooks/use-note-groups.ts` 接线：
- `lastSuccessRef` 记录最近一次成功结果；reload 不再 catch 后清空——统一走
  `nextGroupsStateAfterLoad` 落状态。
- 新增 `loadError` 暴露给调用方（表缺失退化与成功时为 null）。
- 失败提示：destructive toast「分组加载失败」（description 带错误信息）；侧栏+笔记页
  双挂载各跑一份 reload → 模块级 5s 冷却去重；离线（`isOnline()` false）不弹，由顶栏
  离线角标表达（对齐 #354 favorites 的约定）；表缺失不弹（文档化空态退化）。
- 未动 `moveNotesToGroup` / 自动归组 / 拖放 / 置顶收藏 / 并发新建。

单测 `apps/web/lib/notes/groups.test.ts`（7 例全过）：
- 失败保留旧 groups+membership（含具体条目断言，不清空）；
- 成功才替换；首次失败空态但 failed=true，与「真的没有分组」区分；
- 未迁移判定（PGRST205/42P01/两种典型文案=true；Failed to fetch / permission
  denied / JWT expired / null=false）；
- `loadNoteGroups` 抛错保留 code；membership 过滤悬空 group_id（既有行为回归）。

## 2026-10-16 步骤 5：本地验证 ✅

- `npx tsc --noEmit`（apps/web）：exit 0
- `pnpm lint`（apps/web）：No ESLint warnings or errors，exit 0
- `npx vitest run`（apps/web）：Test Files 233 passed | 1 skipped；Tests 1766 passed |
  2 skipped（skip 为既有），无失败

下一步：步骤 6——提交三个文件（groups.ts / use-note-groups.ts / groups.test.ts），
push 分支开 PR，等 CI 全绿后 squash 合并。

## 2026-10-16 步骤 6：提交 / PR / 合并 ✅（任务完成）

- 提交 `b664758` `fix(notes): keep note groups when reload fails`（仅 3 个目标文件，
  docs/handoff/* 保持未跟踪）。
- PR #355：https://github.com/joyworkon/Organize/pull/355
- CI 全绿：verify / db-test / e2e-test / sw-e2e / collab-e2e 五项全部 pass。
- `gh pr merge --squash --delete-branch` → master `43f1431`；本地/远程特性分支均已删
  （远程跟踪引用已 `git fetch --prune` 清理），master 已 pull 同步，工作区只剩
  docs/handoff/* 未跟踪目录。

### 剩余事项（不在本任务范围，接续任务参考）
- 拖组 UX 重做、自动归组算法、跨 tab 并发新建（需 DB 唯一约束）——见 codex-resume
  HANDOFF 的列表遗留清单。
- 列表页目前未消费新增的 `loadError`（本任务不要求；后续做分组条内联错误态时可用）。
