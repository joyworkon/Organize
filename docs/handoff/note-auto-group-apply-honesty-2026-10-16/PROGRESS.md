# PROGRESS — note-auto-group-apply-honesty

## 步骤 1：同步 master 并建分支 ✅（2026-10-16）

- `git checkout master && git pull origin master`：Already up to date，HEAD = `6242f11`（与 TASK.md 基线一致）。
- `git checkout -b fix/note-auto-group-apply-honesty`，当前分支即此。
- 工作区仅未跟踪的 `docs/handoff/*`，按要求保持未跟踪、不 add。
- 下一步：步骤 2，读 `auto-group-dialog.tsx` / `groups.ts`，核对 apply 失败路径缺什么，写回本文件。

## 步骤 2：核对 apply 失败路径现状 ✅（2026-10-16）

分支 `fix/note-auto-group-apply-honesty`，HEAD 仍 `6242f11`。核对结论：

`apps/web/components/notes/auto-group-dialog.tsx` 的 `apply()`（103–129 行）：
- 循环内按建议依次：同名（忽略大小写）复用已有组，否则 `createNoteGroup`（order 递增）→ `moveNotesToGroup` → `movedNotes += p.noteIds.length`。
- 全成功：`notifyNoteGroupsChanged()` + toast「已应用 X 个分组，整理了 Y 篇笔记」（X 取 `acceptedCount`）+ 关对话框。此路径保持不变。
- `catch` 缺两件事：
  1. **不广播刷新**——`movedNotes` 是 try 块局部变量，catch 里拿不到；即使前面已成功建组/移动，也不调 `notifyNoteGroupsChanged()`，侧栏/分组条/列表仍显示旧 membership。
  2. **toast 谎报整次失败**——固定「应用分组失败」，不说明已成功多少。另有第三种中途态：某组建组成功但 `moveNotesToGroup` 失败，服务器上留下一个空组，同样无刷新无说明。

`apps/web/lib/notes/groups.ts`（只读核对）：
- `notifyNoteGroupsChanged()`：无参，window 上派发 `organize:note-groups-changed`，重复调用安全。
- `createNoteGroup(supabase, userId, name, sortOrder)` → `Promise<NoteGroup>`，失败 throw Error。
- `moveNotesToGroup(supabase, userId, noteIds, groupId|null)`：先删旧归属再插入新归属，任一步失败 throw。语义不改。
- `auto-group.ts` 只用到 `proposeGroupsLocally` / `AutoGroupNote` / `GroupProposal` 类型；算法不动。

修复设计（步骤 3 将做）：
- 新增 `apps/web/lib/notes/auto-group-apply.ts` 纯函数：`describeAutoGroupApplyFailure(appliedGroups, movedNotes, error, createdButUnapplied=0)` → `{ title, description?, wroteAnything }`（wroteAnything 为 true 时调用方需广播刷新）；另加 `describeAutoGroupApplySuccess(appliedGroups, movedNotes)` 保持成功文案原样且可测。
- `apply` 接线：计数器 `appliedGroups` / `movedNotes` 提到 try 外；组内用 `created` 标志区分「已建组但未完成移动」（失败发生在 moveNotesToGroup 时=1）；catch 里 `wroteAnything` 时 `notifyNoteGroupsChanged()`，toast 用诚实文案 + `variant: "destructive"`，`setPhase("preview")`。
- 不动：算法、AI route、dialog 布局、moveNotesToGroup 语义、#357/#356 行为。

## 步骤 3：最小诚实修复 ✅（2026-10-16）

分支 `fix/note-auto-group-apply-honesty`（未提交）。改动两个文件：

1. 新增 `apps/web/lib/notes/auto-group-apply.ts`：
   - `describeAutoGroupApplyFailure(appliedGroups, movedNotes, error, createdButUnapplied=0)` → `{ title, description?, wroteAnything }`。
     全失败（三者皆 0）→「应用分组失败」；只建组未移动 →「已创建 N 个分组，但整理笔记失败」；已移动 →「已整理 N 篇到 M 个分组，后续失败」。description 拼接「另有 N 个新建分组还没放入笔记」与错误信息。
   - `describeAutoGroupApplySuccess(appliedGroups, movedNotes)` → 原成功文案原样（可测、防误用失败模板）。
2. `apps/web/components/notes/auto-group-dialog.tsx` `apply()`：
   - `appliedGroups` / `movedNotes` / `createdButUnapplied` 计数器提到 try 外；建组成功置 `createdButUnapplied=1`，该组移动成功后清零。
   - 全成功路径行为不变（`notifyNoteGroupsChanged()` + 原成功 toast，改用 success helper，文案相同 + 关闭）。
   - catch：`failure.wroteAnything` 为 true 时 `notifyNoteGroupsChanged()`；toast 用诚实文案 + `variant: "destructive"`；`setPhase("preview")` 保持。

未动：`proposeGroupsLocally`、AI route、dialog 布局、`moveNotesToGroup` 语义、事务/RPC、跨 tab 并发、#357/#356。
下一步：步骤 4，写 `apps/web/lib/notes/auto-group-apply.test.ts`。

## 步骤 4：单测 ✅（2026-10-16）

新增 `apps/web/lib/notes/auto-group-apply.test.ts`（6 用例，全过）：
- 全失败：维持「应用分组失败」，`wroteAnything=false`；
- 仅创建组后失败：「已创建 1 个分组，但整理笔记失败」，description 含「另有 1 个新建分组还没放入笔记」+ 错误信息，`wroteAnything=true`；
- 移动部分后失败：「已整理 5 篇到 2 个分组，后续失败」；
- 移动部分后、失败组已建好：标题报已整理量，description 补空组说明；
- 非 Error 错误降级字符串；空错误信息 description 省略；
- 全成功文案不误用失败模板（成功不含「失败」，失败不含「已应用」）。
未为大 mock 整页 Dialog 写测试。

## 步骤 5：本地验证 ✅（2026-10-16）

- `corepack pnpm -C apps/web exec tsc --noEmit` → EXIT=0
- `corepack pnpm -C apps/web lint` → EXIT=0（No ESLint warnings or errors）
- `corepack pnpm -C apps/web exec vitest run` → EXIT=0（Test Files 235 passed | 1 skipped；Tests 1776 passed | 2 skipped；jsdom window.focus 噪音为既有 stderr，非失败）
- 单跑新文件 `vitest run lib/notes/auto-group-apply.test.ts` → 6 passed，EXIT=0

## 步骤 6：提交 / PR / 合并 ✅（2026-10-16）

- 提交 `4a30cec` `fix(notes): report partial auto-group apply failures honestly`（只 add 三个代码/测试文件，`docs/handoff/*` 保持未跟踪）。
- push 分支 → **PR #358** https://github.com/joyworkon/Organize/pull/358。
- CI 五项全绿：verify / db-test / e2e-test / sw-e2e / collab-e2e 全 pass。
- `gh pr merge 358 --squash --delete-branch` → master 现为 `4151012`；本地已切回 master 并 pull，特性分支（本地+远程）已删。
- 工作区仅剩未跟踪 `docs/handoff/*`（按任务要求）。

## 任务完成 ✅

目标达成：自动归组「应用」部分成功后失败时，UI 通过 `notifyNoteGroupsChanged()` 与服务器一致，toast 如实说明已应用多少、失败在哪一步；全成功路径行为不变。范围未扩大（算法 / AI route / moveNotesToGroup 语义 / 跨 tab 并发 / 事务化均未动）。无剩余事项。
