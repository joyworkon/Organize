# 任务：任务详情页「完成并复盘」——没完成就不写复盘、复盘保存失败要诚实（规划：五狗；执行：ZCode）

仓库 /Users/k/Documents/ZCode/Organize，基线 master `b96522c`（#370 已合并）。只做下面这一件事，不要扩大范围。

## 背景
`docs/design/migration-plan.md` 测试矩阵「data & network」要求：失败可重试、不假装成功、状态配文字。#370 让任务详情页 `handleStatusChange` 在前置检查失败/有未完成前置时弹确认，但留下了一个已登记遗留：**用户在确认框里点「取消」后，`handleComplete` 仍然会写复盘（lessons）**。本轮只修「完成弹窗 → handleComplete → 写复盘」这条链路。

现状（请先核对，文件 `apps/web/app/(main)/tasks/[id]/page.tsx` 与 `apps/web/components/tasks/complete-task-dialog.tsx`）：
1. `handleStatusChange` 返回 `void`：确认框取消时 `return`、`saveTask` 失败时也只是不继续——调用方无法知道任务到底有没有被标记为完成。
2. `handleComplete`（约 505–527 行）先 `await handleStatusChange("done")`，**不管结果**，只要有复盘内容就 `insert` 到 `lessons`；所以「取消确认」或「保存任务失败」后，复盘照样写进去，任务却没完成。
3. `lessons` 的 `insert` **不检查 `error`**；`getUser()` 拿不到用户时也静默跳过——复盘没存上，用户却看不到任何提示。
4. `CompleteTaskDialog` 的 `handleQuickComplete` / `handleSaveReflection` 在 `await onComplete(...)` 后**无条件** `handleClose()`，会清空用户已写的复盘文字并关闭弹窗，即使什么都没保存。

## 目标
1. `handleStatusChange` 改为返回 `Promise<boolean>`：只有任务确实保存为新状态（`saveTask` 返回 true）才返回 true；确认框取消或保存失败返回 false。其余行为（确认文案、重复任务生成、toast）**完全不变**。页面上其它调用 `handleStatusChange` 的地方忽略返回值即可，行为不变。
2. `handleComplete` 改为返回 `Promise<boolean>`：
   - 若 `task.status !== "done"`，先 `await handleStatusChange("done")`；返回 false 就**直接 `return false`**：不写复盘、不关弹窗（保留用户写的复盘文字）。若任务已经是 done（例如上一次复盘保存失败后重试），跳过这一步，不重复保存状态、不重复生成重复任务。
   - 有复盘内容时写 `lessons`：解构 `{ error }` 检查；`getUser()` 无用户或 insert 出错 → `toast({ title: "任务已完成，但复盘保存失败", description: "复盘内容已保留，可重试保存", variant: "destructive" })` 并 `return false`（弹窗保持打开、文字保留，用户可再点保存重试）。
   - 成功路径：关闭弹窗并 `return true`（与现在一致）。
3. `CompleteTaskDialog`：`onComplete` 类型改为 `(...) => Promise<boolean | void>`；`handleQuickComplete` / `handleSaveReflection` 只有在结果 **不是 `false`** 时才 `handleClose()`；结果为 `false` 时保持打开、保留 title/content/lessonType，`saving` 照常在 finally 复位。

## 执行步骤（按顺序，一步做完再做下一步）
1. `git checkout master && git pull origin master`（若 osxkeychain 挂起，用 `git -c 'credential.helper=!gh auth git-credential' pull origin master`），确认 HEAD 为 `b96522c` 或更新；`git checkout -b fix/task-complete-reflection-honesty`。
2. 读并核对上面 4 点现状，逐条把「是否属实」写进 `docs/handoff/task-complete-reflection-honesty-2026-10-17/PROGRESS.md`。
3. 最小诚实修复：按「目标 1–3」改 `page.tsx` 与 `complete-task-dialog.tsx`。
   **勿做**：不改 `saveTask`、`checkTaskCompletionBlockers`、`lib/tasks/dependencies.ts`、`generateNextRecurringTask`、确认框文案；不改依赖面板 `task-dependencies.tsx`、`task-inline-detail.tsx`、`app/(main)/tasks/page.tsx`；不改 lessons 表结构/RLS/RPC；不改 `globals.css`；不改弹窗的视觉布局。「查回前置少于 depIds 时按无阻塞处理」仍是遗留，本轮不动。
4. 测试：新增 `apps/web/components/tasks/complete-task-dialog.test.tsx`（参照同目录 `task-dependencies.test.tsx` / `task-inline-detail.test.tsx` 现有的渲染与断言写法，不要新装依赖），至少覆盖：(1) 快速完成，`onComplete` resolve `undefined` 或 `true` → 调用 `onClose`；(2) 写复盘后保存，`onComplete` resolve `false` → **不**调用 `onClose`，复盘输入框里的文字仍在；(3) 再次点保存且 resolve `true` → 调用 `onClose`；(4) `onComplete` 收到的参数包含填写的 title/content/lessonType。如果页面层 `handleComplete` 不易单测，就在 PROGRESS.md 写明原因并手工说明各分支逻辑，不要为测而大改页面结构。
5. 本地验证并记录退出码（仓库根目录跑）：`corepack pnpm -C apps/web exec tsc --noEmit`、`corepack pnpm -C apps/web lint`、`corepack pnpm -C apps/web exec vitest run`。全部通过才继续。
6. 提交（如 `fix(tasks): don't save reflection when completion is cancelled or fails`），只 add 本次代码/测试文件（`docs/handoff/*` 保持未跟踪）；push 分支（osxkeychain 挂起就用 `git -c 'credential.helper=!gh auth git-credential' push -u origin <分支>`，不改全局配置），`gh pr create`，正文写清问题、改法、测试。等 CI 全绿后 `gh pr merge --squash --delete-branch`，再同步 master。CI 失败就看真实日志修；Docker Hub 限流或与改动无关的已知时序 flake（如 collab-e2e 同步块双浏览器）可只重跑该 job 一次，并在 PROGRESS.md 写明判定依据；修不了就停下写交接。

## 禁止
不 force push、不直推 master、不改 3000/3200 端口上的服务、不动 .env、不写密钥、不改 DB schema/RLS、不改任何 RPC SQL、不做画布、不做跨 tab 并发新建。

## 额度与交接（必须遵守）
官方没有「额度降到 3%」的事件钩子，你要自己保证：
- 每完成上面一个步骤，就把进度追加写到 `docs/handoff/task-complete-reflection-honesty-2026-10-17/PROGRESS.md`（做了什么、当前分支/提交、下一步）。这样随时断掉下一个 Agent 都能接。
- 若你能查到自己的额度，剩余 ≤5% 时开始准备交接，≤3% 时立即停新工作。
- 一旦遇到额度/限流/配额类报错，立刻停止编码，写 `docs/handoff/task-complete-reflection-honesty-2026-10-17/HANDOFF.md`（目标、分支、HEAD、已完成、未完成、验证结果、下一步）和可直接粘贴的 `PROMPT.md`，然后退出。（BigModel 504 这类可重试的网关超时不算额度问题，重试即可。）

## 结束汇报（中文）
做了什么、分支/提交/PR 链接、各验证命令结果、是否合并、剩余事项。
