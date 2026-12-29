# 任务：日历页倒数日加载失败被静默忽略——失败后日历上像「没有倒数日」（规划：五狗；执行：Kimi K3Max）

**执行 Agent：Kimi（`kimi-code/k3` + thinking.effort=max，即 K3Max）**。Codex 约到 2026-10-22 前不可用。难度：小补丁（复用已有纯函数 + 日历页接线 + 一行提示 UI）。

仓库 `/Users/k/Documents/ZCode/Organize`，基线 master `0d185be`（#417 task-repository-load-honesty 已由 Kimi K3Max 合并）。只做下面这件事，不要扩大范围。

## 背景
`docs/design/migration-plan.md` 测试矩阵「data & network」：失败可重试、不假装成功、状态配文字。倒数日独立页 `#385` 已用 `nextCountdownDaysAfterLoad`（`apps/web/lib/tasks/countdown.ts`）诚实化；但**任务日历页**仍静默。

规划方核查（基线 `0d185be`，`apps/web/app/(main)/tasks/calendar/page.tsx`）：

1. **属实（loadCountdowns）**。约 192–201 行：查 `countdown_days` 后 `if (!error) setCountdowns((data || []) as CountdownDay[])`——**有 error 时既不更新也不记错误**；首屏失败时 `countdowns` 仍是初始 `[]`，`TaskMonthView` 收空数组 → 日历上看起来像用户没有任何倒数日。
2. **无 UI**：没有 `loadError` state、没有提示、没有重试；toast 也不弹。用户只能靠刷新或等 `organize:countdown-changed`。
3. **已诚实的对照**：`apps/web/app/(main)/tasks/countdown/page.tsx` 已接线同一纯函数 + EmptyState/行内提示 + `isOnline()` toast。**本任务不要改** countdown 页、不要改 `countdown.ts` 的纯函数签名（可直接 import 复用）。
4. **合法空**：查询**成功**且真正 empty 时日历上不显示倒数日条目——产品语义，不要改。
5. **主任务列表**：本页任务数据来自 `useTaskWorkspaceData`（另有 loading 遮罩）；**本任务只修倒数日这条查询**，不要改任务工作台 data hook、不要改改期/拖拽逻辑。

## 目标
1. **复用纯函数**（不要新建 `*-load.ts`，除非你发现现有函数无法满足——那时先停并写 PROGRESS 说明）：
   - 从 `@/lib/tasks/countdown`（或相对路径）导入 `nextCountdownDaysAfterLoad`、`COUNTDOWN_LOAD_ERROR_MESSAGE`。
   - `loadCountdowns`：把 `{ data, error }` 交给纯函数（`previous` 用 ref 读当前成功快照，避免把 `countdowns` 加进 `useCallback` deps 造成循环）；用返回的 `days` / `loadError` 更新 state。
   - 失败且 `isOnline()`（`@/lib/offline/network`）时弹 destructive toast「倒数日加载失败」（description 可用 loadError）；离线不弹。
   - 成功时清 `loadError` 并替换 `countdowns`。
2. **消费 UI**（只改 `calendar/page.tsx`）：
   - 新增 `loadError: string | null` state。
   - 在 `TaskMonthView` **上方**（同屏内、不要改 `TaskMonthView` 内部）当 `loadError` 时显示一行紧凑 `role="alert"` 提示（`text-xs text-destructive` 或 muted）+ `Button variant="outline" size="sm"`「重试」调 `loadCountdowns`。
   - **不要**因为 loadError 而卸载整个日历或挡住任务格子；有旧 `countdowns` 快照时继续传给 `TaskMonthView`。
   - 真·成功空：不显示该提示行。
3. **单测**：现有 `countdown.test.ts` 已覆盖纯函数——**不要为了本任务重复造轮子**。若你只接线、不改纯函数，可不新增测试文件；若必须微调纯函数（例如把 `data === null` 且无 error 也当失败），则补测并在 PROGRESS 说明理由。优先不改纯函数。
4. **勿做**：不改 `countdown/page.tsx`、`TaskMonthView`、`CalendarAddDialog` 的创建逻辑（除 `onCreated` 已有的 `loadCountdowns` 调用保持）、任务改期/拖拽、`useTaskWorkspaceData`、e2e、API、globals.css；不新增依赖；不做组件渲染测试。

## 执行步骤（按顺序）
1. `git checkout master && git pull origin master`（osxkeychain 挂起用 `git -c 'credential.helper=!gh auth git-credential' pull origin master`），确认 HEAD 为 `0d185be` 或更新；`git checkout -b fix/calendar-countdown-load-honesty`。提交只 add 本任务业务文件与本目录 PROGRESS.md。
2. 核对背景 1–5，写入 PROGRESS.md。若已修好则说明并停止。
3. 改 `calendar/page.tsx`：loadError state + 接线纯函数 + 提示行 + isOnline toast。
4. 本地验证（仓库根）：
   - `corepack pnpm -C apps/web exec tsc --noEmit`
   - `corepack pnpm -C apps/web lint`
   - `corepack pnpm -C apps/web exec vitest run`（全量）
   记录退出码与 vitest 通过数（基线 **2128 passed / 2 skipped**；若未改纯函数，通过数应持平）。不跑 e2e。
5. 提交 → push → `gh pr create` → 等 CI 五项（verify / db-test / e2e-test / sw-e2e / collab-e2e）全绿 → `gh pr merge --squash --delete-branch` → 本地切 master 并 pull。不 force push、不直推 master。合并时 PROGRESS.md 卡住就 stash → 切 master → pop；远端分支没删就 `git push origin --delete <分支>`。
6. **合并后不要开只改 PROGRESS.md 的文档 PR**；最终状态写本地 PROGRESS.md 后**退出进程**。

## 完成定义
- PR 已 squash 合并进 master，本地 master 已同步，进程已退出。
- 日历页倒数日查询失败有提示 + 重试；失败保留上次成功快照；成功 empty 无假错误条。
- 未改勿做清单文件；tsc / lint / vitest 全绿；CI 五项全绿。

## 额度/限流
若额度剩约 3% 或遇限流/配额报错：写 HANDOFF.md + PROMPT.md（含已完成/未完成步骤、确切文件与命令）后退出，不要硬撑。
