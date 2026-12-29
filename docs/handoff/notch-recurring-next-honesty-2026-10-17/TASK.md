# 任务：桌面刘海面板完成重复任务时，下一次实例生成失败要诚实提示（规划：五狗；执行：Codex）

仓库 /Users/k/Documents/ZCode/Organize，基线 master `843a4c8`（#375 已合并）。只做下面这一件事，不要扩大范围。

## 背景
`docs/design/migration-plan.md` 测试矩阵「data & network」要求：不假装成功、状态配文字。
#373 在 `apps/web/lib/tasks/recurring.ts` 新增 `requestNextRecurringTask(supabase, taskId)`，返回
`{ status: "created"; id } | { status: "none" } | { status: "error"; message }`；任务工作台、详情页（#373）、仪表盘今日视图（#374）、子任务面板（#375）都已接上。
登记的遗留：`components/desktop/notch/notch-panel.tsx`、`lib/tasks/repository.ts`、`lib/tasks/task-queue-writer.ts` 仍用旧的 `generateNextRecurringTask`（失败返回 null，静默）。本轮只处理刘海面板 `notch-panel.tsx`。

现状（请先核对，文件 `apps/web/components/desktop/notch/notch-panel.tsx`）：
1. 第 8 行 `import { generateNextRecurringTask } from "@/lib/tasks/recurring";`。
2. `complete` 函数（约第 181–192 行）在 `applyTaskUpdate` 成功后，若 `task.recurrence_rule` 就 `await generateNextRecurringTask(supabase, task.id); setMessage("已完成；重复任务请在主窗口管理");` —— 返回值被丢弃，生成失败时仍显示绿色成功文字（`role="status"`），这是假装成功。
3. 面板已有 `error`（`role="alert"`，红字）和 `message`（`role="status"`，绿字）两个状态；`op.epoch !== epoch.current` 用于丢弃过期操作的结果。

## 目标
1. 在 `apps/web/lib/desktop/notch.ts` 新增一个纯函数（例如 `describeNotchRecurringCompletion(result: NextRecurringTaskResult)`），返回
   `{ kind: "message"; text: "已完成；重复任务请在主窗口管理" }`（created / none）或
   `{ kind: "error"; text: "已完成，但下一次重复任务生成失败：<message>" }`（error）。类型从 `@/lib/tasks/recurring` 以 `import type` 引入。
2. `notch-panel.tsx` 的 `complete`：重复任务分支改用 `requestNextRecurringTask`，拿到结果后先检查 `op.epoch !== epoch.current` 就 return；再按上面纯函数结果 `setMessage(text)` 或 `setError(text)`。**不回滚完成状态**，任务照常从列表移除、照常 `notify("tasks", ...)`。文件内不再使用 `generateNextRecurringTask` 就删掉旧 import。
3. 非重复任务分支（`setUndo`）和其他逻辑一律不动。

## 执行步骤（按顺序，一步做完再做下一步）
1. `git checkout master && git pull origin master`（若 osxkeychain 挂起，用 `git -c 'credential.helper=!gh auth git-credential' pull origin master`），确认 HEAD 为 `843a4c8` 或更新；`git checkout -b fix/notch-recurring-next-honesty`。
2. 读并核对上面 3 点现状，逐条把「是否属实」写进 `docs/handoff/notch-recurring-next-honesty-2026-10-17/PROGRESS.md`。
3. 按「目标」修改 `apps/web/lib/desktop/notch.ts` 和 `apps/web/components/desktop/notch/notch-panel.tsx`。
   **勿做**：不改 `recurring.ts`、`repository.ts`、`task-queue-writer.ts`、`task-hierarchy.tsx`、`today-view.tsx`、任务工作台/详情页；不改 `applyTaskUpdate`；不改 notch 的 Tauri/原生事件逻辑；不改 DB schema/RLS/RPC/迁移；不改 `globals.css`；不新增依赖。
4. 测试：在现有 `apps/web/lib/desktop/notch.test.ts` 补纯函数用例：created → message 文案；none → message 文案；error → error 文案且包含错误信息。NotchPanel 没有组件测试，不要求新建（若你判断能低成本新建也可以，但不是必须）。
5. 本地验证并记录退出码（仓库根目录跑）：`corepack pnpm -C apps/web exec tsc --noEmit`、`corepack pnpm -C apps/web lint`、`corepack pnpm -C apps/web exec vitest run`（当前基线 1909 passed）。全部通过才继续。
6. 提交（如 `fix(desktop): surface recurring next-instance failures in notch panel`），只 add 本次代码/测试文件（`docs/handoff/*` 保持未跟踪）；push 分支（osxkeychain 挂起就用 `git -c 'credential.helper=!gh auth git-credential' push -u origin <分支>`，不改全局配置），`gh pr create`，正文写清问题、改法、测试、本轮未改的其他调用方（repository / task-queue-writer）。等 CI 全绿（verify / db-test / sw-e2e / e2e-test / collab-e2e）后 `gh pr merge --squash --delete-branch`，再切回 master 同步。CI 失败就看真实日志修；Docker Hub 限流或与改动无关的已知时序 flake（如 collab-e2e 双浏览器同步块）可只重跑该 job 一次，并在 PROGRESS.md 写明判定依据；修不了就停下写交接。

## 禁止
不 force push、不直推 master、不改 3000/3200 端口上的服务、不动 .env、不写密钥、不改 DB schema/RLS、不改任何 RPC SQL、不做画布、不做跨 tab 并发新建。

## 额度与交接（必须遵守）
官方没有「额度降到 3%」的事件钩子，你要自己保证：
- 每完成上面一个步骤，就把进度追加写到 `docs/handoff/notch-recurring-next-honesty-2026-10-17/PROGRESS.md`（做了什么、当前分支/提交、下一步）。这样随时断掉下一个 Agent 都能接。
- 若你能查到自己的额度，剩余 ≤5% 时开始准备交接，≤3% 时立即停新工作。
- 一旦遇到额度/限流/配额类报错（usage limit / rate limit / quota），立刻停止编码，写 `docs/handoff/notch-recurring-next-honesty-2026-10-17/HANDOFF.md`（目标、分支、HEAD、已完成、未完成、验证结果、下一步）和可直接粘贴的 `PROMPT.md`，然后退出。

## 结束汇报（中文）
做了什么、分支/提交/PR 链接、各验证命令结果、是否合并、剩余事项。
