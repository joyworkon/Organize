# PROGRESS — countdown-load-honesty

## 步骤 1：同步与建分支 ✅

- `git pull origin master` → Already up to date，HEAD = `06e9ce8`（与任务基线一致）。
- `git checkout -b fix/countdown-load-honesty`。

## 步骤 2：核查背景 1–5 ✅

逐条核对 `apps/web/app/(main)/tasks/countdown/page.tsx`（基线 06e9ce8）：

1. **属实**：`loadDays` 的 catch（66 行）只弹 destructive toast「倒数日加载失败」，无 `loadError` state、无错误 EmptyState / 重试按钮。
2. **属实**：首屏失败 `days` 保持初始 `[]`，`loading` 结束后走 153 行 `visibleDays.length === 0` 分支，154 行显示「还没有倒数日」+「添加倒数日」，加载失败被伪装成空库。
3. **属实**：有旧列表时失败未 `setDays`（快照意外保留），但 toast 消失后无常驻错误提示、无重试入口（只能靠 `organize:countdown-changed` 事件或刷新）。
4. **属实**：66 行 toast 未用 `isOnline()`（`@/lib/offline/network` 已确认导出）门控，离线也弹「加载失败」。
5. **属实**：66 行 `error instanceof Error ? error.message : undefined` —— Supabase/Postgrest 错误常非 `Error` 实例，message 会被丢掉变 undefined。

结论：与 TASK.md 描述完全一致，未被修过，按最小范围继续。

## 步骤 3：最小修改 ✅

- `apps/web/lib/tasks/countdown.ts`：新增 `COUNTDOWN_LOAD_ERROR_MESSAGE`、`CountdownDaysLoadPlan`、`nextCountdownDaysAfterLoad({ previous, data, error })`（失败保留 previous + message 文案，空则兜底；成功 `data ?? []` 清错），与 note-tree-load.ts 同构。
- `apps/web/lib/tasks/countdown.test.ts`：补 4 条用例——成功替换并清错；error 保留 previous（非 Error 实例的 `{ message }` 也要读出）；message 为空白/缺失时兜底文案；data 为 null/undefined 且无 error → 空数组 + loadError null。
- `apps/web/app/(main)/tasks/countdown/page.tsx`：
  - 新增 `loadError` state 与 `daysRef`（引用读 previous，避免把 days 加进 loadDays deps 经 useEffect 造成重载循环）；
  - `loadDays` 成功/失败统一走纯函数：失败不 setDays 新值（保留快照）、写 loadError、`isOnline()` 才弹 destructive toast（description=loadError）；
  - 渲染：`loadError && days.length === 0` → EmptyState「倒数日加载失败」+ outline 重试；有旧列表且 loadError → 列表上方 `role="alert"` 行内提示 + `size="sm"` outline 重试（与 tags 页 countsFailed 同款）；
  - 其余（保存/删除/对话框/搜索/mutateTrash/sort/display）未动。

## 步骤 4–5：测试与本地验证 ✅（仓库根目录，2026-10-17）

| 命令 | 退出码 | 结果 |
| --- | --- | --- |
| `corepack pnpm -C apps/web exec tsc --noEmit` | 0 | 无错误 |
| `corepack pnpm -C apps/web lint` | 0 | No ESLint warnings or errors |
| `corepack pnpm -C apps/web exec vitest run` | 0 | **1944 passed / 2 skipped**（基线 1940+4，无失败） |
| `corepack pnpm -C apps/web exec vitest run lib/tasks/countdown.test.ts` | 0 | 8 passed（原 4 + 新 4） |

未跑 e2e（按任务要求不占用 3000 端口）。

## 步骤 6：提交 → PR → CI → 合并 ✅

- 提交 `b5a8b6d`（3 files changed, 122 insertions, 7 deletions；handoff 文档按惯例不入库），push `fix/countdown-load-honesty`。
- PR：https://github.com/joyworkon/Organize/pull/385
- CI 五项全绿：verify 3m20s / db-test 1m30s / e2e-test 7m10s / sw-e2e 4m16s / collab-e2e 11m3s，无重跑。
- `gh pr merge 385 --squash --delete-branch` → master `baf925e`；本地已切回 master 并 pull 到最新。

## 完成定义核对 ✅

- PR 已 squash 合并进 master（baf925e），本地 master 已 pull。
- 倒数日查询失败不再显示「还没有倒数日」：首屏失败 → 错误 EmptyState + outline 重试；有旧列表 → 快照保留 + `role="alert"` 行内提示 + sm outline 重试。
- destructive toast 用 `isOnline()` 门控，离线不弹。
- `nextCountdownDaysAfterLoad` 纯函数 + 4 条单测；tsc / lint / vitest（1944 passed / 2 skipped）/ CI 五项全绿。

任务完成，无 HANDOFF 需要写。


