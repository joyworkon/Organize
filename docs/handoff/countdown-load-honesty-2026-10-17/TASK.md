# 任务：倒数日页加载失败被静默吞掉——失败后仍显示「还没有倒数日」（规划：五狗；执行：ZCode）

仓库 /Users/k/Documents/ZCode/Organize，基线 master `06e9ce8`（#384 已合并）。只做下面这件事，不要扩大范围。

## 背景
`docs/design/migration-plan.md` 测试矩阵「data & network」：失败可重试、不假装成功、状态配文字。#381–#384 已修完笔记列表 / 收藏夹 / 标签列表 / 标签详情的同类问题。规划方核查发现**倒数日页** `apps/web/app/(main)/tasks/countdown/page.tsx` 的 `loadDays`（约 53–70 行）仍不诚实：

1. `catch` 里只弹 destructive toast「倒数日加载失败」，**没有** `loadError` state，也**没有**错误 EmptyState / 重试按钮。
2. 首屏失败时 `days` 仍是初始 `[]`，`loading` 结束后走 `visibleDays.length === 0` 分支，显示 EmptyState「还没有倒数日」+「添加倒数日」（约 154 行），把加载失败伪装成「从没建过倒数日」。
3. 有旧列表时虽未 `setDays`（意外保留了快照），但 toast 消失后用户看不到常驻错误提示，也无法点重试（只能靠事件 `organize:countdown-changed` 或刷新）。
4. toast 未用 `isOnline()` 门控（`@/lib/offline/network`），离线也会弹「加载失败」类 toast；参考 favorites/tags 页：离线不弹 destructive toast。
5. `catch` 里 `error instanceof Error ? error.message` 对 Supabase/Postgrest 错误对象可能拿不到 message（它们常不是 `Error` 实例）——失败文案应优先取 `error.message`（有字符串就用），否则用「加载倒数日失败」。

参考写法：`apps/web/app/(main)/favorites/page.tsx`（`loadError` + EmptyState「…加载失败」+ outline 重试 + `isOnline()`）、`apps/web/lib/notes/note-tree-load.ts` 的「失败保留 previous」纯函数模式。

## 目标
1. **加载失败诚实化**：`loadDays` 解构查询的 `{ data, error }`（或保持 try/catch，但失败分支必须写 loadError）。失败时：
   - **不** `setDays`（保留上次成功快照；首屏 previous 为空数组）；
   - 新增 state `loadError: string | null`（文案用 error.message，trim 后为空则「加载倒数日失败」）；
   - 在线时（`isOnline()`）弹 destructive toast「倒数日加载失败」（可带 description=loadError），离线不弹；
   - `setLoading(false)` 照常（现有 finally）。
   成功时：清 `loadError`，再 `setDays(...)`。
2. **渲染**（`loading` 之后）：
   - `loadError && days.length === 0` → `EmptyState`：`icon={CalendarDays}`、`title="倒数日加载失败"`、`description={loadError}`、`action={<Button variant="outline" onClick={() => void loadDays()}>重试</Button>}`。不要再显示「还没有倒数日」/「添加倒数日」。
   - 有旧列表且 `loadError`：继续显示列表；在列表上方加一行 `role="alert"` 行内提示「倒数日加载失败」+ `variant="outline" size="sm"` 重试（与 tags 列表 countsFailed 同款）。
   - 真成功且为空：维持现有 EmptyState「还没有倒数日」/搜索空「没有匹配的倒数日」。
3. **纯函数（便于单测）**：在已有 `apps/web/lib/tasks/countdown.ts` 增加例如 `nextCountdownDaysAfterLoad({ previous, data, error })`，返回 `{ days: CountdownDay[]; loadError: string | null }`：
   - `error` 非空 → `days: previous`，`loadError` 取 message（空则「加载倒数日失败」）；
   - 成功 → `days: data ?? []`，`loadError: null`。
   在同目录 `countdown.test.ts` 至少补：成功写入新列表；error 保留 previous；error.message 为空时默认文案；`data` 为 null/undefined 且无 error → 空数组且 loadError null。
4. **勿做**：不改保存/删除逻辑、`sortCountdownDays`/`countdownDisplay` 现有行为、对话框 UI、搜索过滤、`mutateTrash`、其它页面、DB schema/RLS/RPC、`globals.css`、布局视觉（除错误提示行）。

## 执行步骤（按顺序，一步做完再做下一步）
1. `git checkout master && git pull origin master`（osxkeychain 挂起就用 `git -c 'credential.helper=!gh auth git-credential' pull origin master`），确认 HEAD 为 `06e9ce8` 或更新；`git checkout -b fix/countdown-load-honesty`。
2. 读 `apps/web/app/(main)/tasks/countdown/page.tsx` 全文与 `apps/web/lib/tasks/countdown.ts`，并参考 favorites 页失败分支，逐条核对上面背景 1–5 是否属实，写进 PROGRESS.md。若与描述不符（例如已被修过），停下写 PROGRESS.md + HANDOFF.md 退出，交给规划方。
3. 按「目标 1–3」做最小修改：改 `countdown/page.tsx`，在 `lib/tasks/countdown.ts` + `countdown.test.ts` 加纯函数与用例。
4. 测试（不新装依赖，vitest）：新用例全过；已有 `countdown.test.ts` 与全量 `vitest run` 保持通过（基线 **1940 passed / 2 skipped**，只能多不能少，不能有失败）。
5. 本地验证并把命令与退出码写进 PROGRESS.md（仓库根目录跑）：
   - `corepack pnpm -C apps/web exec tsc --noEmit`
   - `corepack pnpm -C apps/web lint`
   - `corepack pnpm -C apps/web exec vitest run`（记录 passed/skipped）
   - **不要在本地跑 e2e**（会占用 3000 端口上的服务）。
6. 提交 → push → `gh pr create` → 等 CI 五项（verify / db-test / e2e-test / sw-e2e / collab-e2e）全绿 → `gh pr merge --squash --delete-branch`。不 force push、不直推 master。每步追加 PROGRESS.md。
7. 遇额度/限流/配额报错或额度剩约 3%：写 HANDOFF.md + PROMPT.md 后退出，不要硬撑。

## 完成定义
- PR 已 squash 合并进 master，本地 master 已 pull。
- 倒数日查询失败不再显示「还没有倒数日」；有错误 EmptyState/行内提示 + 重试；成功快照保留；离线不弹 destructive toast。
- 纯函数单测覆盖上述分支；tsc/lint/vitest 全绿；CI 五项全绿。
