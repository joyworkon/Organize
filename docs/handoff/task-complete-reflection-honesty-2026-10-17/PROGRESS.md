# PROGRESS — 任务详情页「完成并复盘」诚实修复

## 步骤 1：同步 master、建分支 ✅

- `git checkout master && git pull origin master` → Already up to date，HEAD = `b96522c`（与基线一致）。
- 已建分支 `fix/task-complete-reflection-honesty`。

## 步骤 2：核对 4 点现状 ✅（2026-10-17）

文件：`apps/web/app/(main)/tasks/[id]/page.tsx`（基线行号）、`apps/web/components/tasks/complete-task-dialog.tsx`。

1. **属实**。`handleStatusChange`（page.tsx:470–503）签名返回 `void`：确认框取消时 `return`（479、485 行）；`saveTask` 的结果存入局部 `ok`（494 行）只用于决定是否生成重复任务（496–502 行），从不返回给调用方。
2. **属实**。`handleComplete`（505–528 行）第 507 行 `await handleStatusChange("done")` 丢弃结果；509 行起只要有 `reflectionData.content?.trim()` 就 insert `lessons`；无论任务是否真的被标记完成，527 行 `setCompleteDialogOpen(false)` 无条件关弹窗。
3. **属实**。512–523 行 `lessons` insert 未解构 `error`（`await supabase.from("lessons").insert({...})` 结果被丢弃）；510–511 行 `const { data: { user } } = await getUser()` 后以 `if (user)` 包裹 insert——无用户时静默跳过，用户看不到任何失败提示。
4. **属实**。complete-task-dialog.tsx 的 `handleQuickComplete`（41–49）/`handleSaveReflection`（51–64）在 `await onComplete(...)` 后无条件 `handleClose()`；`handleClose`（66–73 行）会清空 title/content/lessonType 并 `onClose()`，导致失败时用户写的复盘文字被清掉、弹窗被关。

其它 `handleStatusChange` 调用点：仅 page.tsx:725 状态 Select 的 `onValueChange`，忽略返回值即可，行为不变。

## 步骤 3：改代码 ✅

- `page.tsx`：
  - `handleStatusChange` 签名改为 `Promise<boolean>`：两处确认框取消 `return false`，末尾 `return ok`（saveTask 的真实结果）。确认文案、重复任务生成、toast 全部未动。
  - `handleComplete` 签名改为 `Promise<boolean>`：`!task` 返回 false；`task.status !== "done"` 时先 `handleStatusChange("done")`，失败直接 `return false`（不写复盘不关弹窗）；已是 done 则跳过（不重复生成重复任务）；复盘写入解构 `{ error: lessonError }`，无用户或 insert 失败统一 toast「任务已完成，但复盘保存失败 / 复盘内容已保留，可重试保存」并 `return false`；成功路径 `setCompleteDialogOpen(false)` + `return true`。
  - 原代码里 `content: reflectionData.content.trim() ? {...} : null` 三元恒真（外层已判 trim），顺带简化为直接对象。
  - 页面其它调用点仅状态 Select（page.tsx:725 附近）`onValueChange={(v) => handleStatusChange(v)}`，忽略返回值，未改。
- `complete-task-dialog.tsx`：`onComplete` 类型改 `Promise<boolean | void>`；`handleQuickComplete` / `handleSaveReflection` 只在 `result !== false` 时 `handleClose()`；`saving` 照常 finally 复位。视觉布局未动。
- 禁改清单（saveTask / checkTaskCompletionBlockers / dependencies.ts / recurring / 确认文案 / task-dependencies.tsx / task-inline-detail.tsx / tasks/page.tsx / lessons 表 / globals.css）均未触碰。

## 步骤 4：测试 ✅

新增 `apps/web/components/tasks/complete-task-dialog.test.tsx`（jsdom + createRoot/act，参照 task-dependencies.test.tsx / task-inline-detail.test.tsx / note-page-menu.test.tsx 的既有模式；mock Radix Dialog 为内联渲染、Select 为原生 select；未新增依赖）。5 个用例：

1. 快速完成 resolve `undefined`（旧契约）→ onClose 调用；
2. 快速完成 resolve `true` → onClose 调用；
3. 写复盘保存 resolve `false` → onClose **不**调用，title/content/lessonType（insight）全部保留；
4. 失败后重试（`mockResolvedValueOnce(false)` 再 `true`）→ 第二次点保存 onClose 调用；
5. `onComplete` 参数含 trim 后的 title/content 与所选 lessonType。

页面层 `handleComplete` 未单测：页面组件聚合了 supabase client、路由、十几个子组件，现有测试无该页先例，为测而拆页面结构违反任务约束。分支逻辑已在上方逐条手工说明（取消/保存失败 → return false 不写复盘；无用户/insert error → toast + return false；重试时 status 已 done 跳过状态保存）。

## 步骤 5：本地验证 ✅（仓库根目录，退出码）

- `corepack pnpm -C apps/web exec tsc --noEmit` → exit 0
- `corepack pnpm -C apps/web lint` → exit 0，`✔ No ESLint warnings or errors`
- `corepack pnpm -C apps/web exec vitest run` → 全过：248 文件 passed + 1 skipped，1891 用例 passed + 2 skipped（skip 为既有；stderr 的 jsdom Notification 噪音来自既有 notifications-click 测试，非失败）

## 步骤 6：提交 / PR / 合并 ✅（全部完成）

- 提交 `6ece627`（3 文件：page.tsx、complete-task-dialog.tsx、新增 complete-task-dialog.test.tsx；docs/handoff/* 保持未跟踪）。
- push 分支 `fix/task-complete-reflection-honesty`，开 PR：https://github.com/joyworkon/Organize/pull/371
- CI 五项全绿：verify 2m5s / db-test 2m27s / e2e-test 7m15s / sw-e2e 4m3s / collab-e2e 12m21s（无重跑，无 flake）。
- `gh pr merge 371 --squash --delete-branch` → master `4cbfc17`，本地/远程特性分支已删，master 已同步。
- 无遗留：本任务范围内全部完成。「查回前置少于 depIds 时按无阻塞处理」按任务要求仍为登记遗留，本轮未动。

