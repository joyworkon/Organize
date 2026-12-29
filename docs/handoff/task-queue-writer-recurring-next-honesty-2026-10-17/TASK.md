# 任务：离线回放补生成重复任务下一次实例失败时要诚实提示（规划：五狗；执行：Codex）

> **模型：`gpt-6.1-sol`**。理由：这是保存/同步链路上的一般功能修复，需要给回放 writer 加一个回调参数、改两个调用方的提示，并新建 writer 单测；不涉及异步竞态、RLS 或协作冲突，不需要 astra；也不是纯 UI 小补丁，不用 luna。若反复失败（如 CI 修不好），写交接并换 `gpt-6-astra`。

仓库 /Users/k/Documents/ZCode/Organize，基线 master `e558fb7`（#376 已合并）。只做下面这一件事，不要扩大范围。

## 背景
`docs/design/migration-plan.md` 测试矩阵「data & network」要求：不假装成功、状态配文字。
#373 在 `apps/web/lib/tasks/recurring.ts` 新增 `requestNextRecurringTask(supabase, taskId)`，返回
`{ status: "created"; id } | { status: "none" } | { status: "error"; message }`；工作台、详情页、今日视图、子任务面板、刘海面板（#373–#376）都已接上。
登记的遗留：`lib/tasks/task-queue-writer.ts`、`lib/tasks/repository.ts` 仍用旧的 `generateNextRecurringTask`（失败返回 null，静默）。本轮只处理 `task-queue-writer.ts`（离线回放，真实在用的路径）。`repository.ts` 的 `updateTaskStatus` 目前没有外部调用方，本轮不动。

现状（请先核对）：
1. `apps/web/lib/tasks/task-queue-writer.ts` 第 15 行 `import { generateNextRecurringTask } from "./recurring";`。
2. `createTaskQueueWriter(supabase)` 的 `updateTask`：原子更新 `result.status === "applied"` 且 `patch.status === "done"` 时 `await generateNextRecurringTask(supabase, id);` —— 返回值丢弃，生成失败时用户看到的只有「已同步 N 项离线更改」，重复链静默断掉，这是假装成功。
3. 调用方只有两处：`apps/web/app/(main)/tasks/page.tsx` 的 `replayPendingOps`（约第 412 行）和 `apps/web/app/(main)/tasks/[id]/page.tsx` 的 `replayRef.current`（约第 151 行），都是 `replayTaskOps(createTaskQueueWriter(supabase), ops)`。
4. 目前没有 `task-queue-writer.test.ts`。

## 目标
1. `createTaskQueueWriter(supabase, options?)` 新增可选第二参数 `options?: { onRecurringNextError?: (taskId: string, message: string) => void }`（类型可导出，如 `TaskQueueWriterOptions`）。不传时行为与现在一致（不抛错）。
2. `updateTask` 的补生成分支改用 `requestNextRecurringTask`；结果为 `error` 时调用 `options?.onRecurringNextError?.(id, result.message)`。**无论 created/none/error，`updateTask` 都仍返回 `{ error: null }`**（字段更新已成功落库，不能把这个 op 送进 dead-letter 或重试）。`already_applied` 仍不补生成。不再使用就删掉 `generateNextRecurringTask` 的 import。
3. 两个调用方：每次回放前建一个本地数组收集失败（taskId + message），传 `onRecurringNextError`；回放结束后若有失败，额外 `toast({ title: "\${n} 项已完成的重复任务同步成功，但下一次实例生成失败", description: <第一条 message>, variant: "destructive" })`。原有「已同步 N 项」「dead-letter」等提示和逻辑一律不动。
4. 文件头注释里「重复任务离线期间被勾完成…」那一条补一句：生成失败通过回调如实上报，不影响该 op 的同步结果。

## 执行步骤（按顺序，一步做完再做下一步）
1. `git checkout master && git pull origin master`（若 osxkeychain 挂起，用 `git -c 'credential.helper=!gh auth git-credential' pull origin master`），确认 HEAD 为 `e558fb7` 或更新；`git checkout -b fix/task-queue-writer-recurring-next-honesty`。
2. 读并核对上面 4 点现状，逐条把「是否属实」写进本目录 `PROGRESS.md`。
3. 按「目标」修改 `task-queue-writer.ts` 和两个页面。
   **勿做**：不改 `recurring.ts`、`repository.ts`、`atomic-update.ts`、`lib/offline/task-queue.ts`（replayTaskOps 与 TaskQueueWriter 类型）、dead-letter 逻辑；不改 today-view / task-hierarchy / notch；不改 DB schema/RLS/RPC/迁移；不改 `globals.css`；不新增依赖。
4. 测试：新建 `apps/web/lib/tasks/task-queue-writer.test.ts`（用 `vi.mock("./atomic-update")` 或注入假 supabase，参考 `recurring.test.ts` 的假 rpc 写法），至少覆盖：
   - status=done + applied + RPC 返回 error → 回调收到 (id, message)，`updateTask` 返回 `{ error: null }`；
   - status=done + applied + RPC 返回新 id 或 null → 回调不被调用；
   - status=done + already_applied → 不调用 `complete_recurring_task`；
   - 不传 options 且 RPC 报错 → 不抛错、返回 `{ error: null }`。
   页面不要求新建组件测试。
5. 本地验证并记录退出码（仓库根目录跑）：`corepack pnpm -C apps/web exec tsc --noEmit`、`corepack pnpm -C apps/web lint`、`corepack pnpm -C apps/web exec vitest run`（当前基线 1912 passed / 2 skipped）。全部通过才继续。
6. 提交（如 `fix(tasks): surface recurring next-instance failures during offline replay`），只 add 本次代码/测试文件（`docs/handoff/*` 保持未跟踪）；push 分支（osxkeychain 挂起就用 `git -c 'credential.helper=!gh auth git-credential' push -u origin <分支>`，不改全局配置），`gh pr create`，正文写清问题、改法、测试、本轮未改的 `repository.ts`。等 CI 全绿（verify / db-test / sw-e2e / e2e-test / collab-e2e）后 `gh pr merge --squash --delete-branch`，再切回 master 同步。CI 失败就看真实日志修；Docker Hub 限流或与改动无关的已知时序 flake（如 collab-e2e 双浏览器同步块）可只重跑该 job 一次，并在 PROGRESS.md 写明判定依据；修不了就停下写交接。

## 禁止
不 force push、不直推 master、不改 3000/3200 端口上的服务、不动 .env、不写密钥、不改 DB schema/RLS、不改任何 RPC SQL、不做画布、不做跨 tab 并发新建。

## 额度与交接（必须遵守）
官方没有「额度降到 3%」的事件钩子，你要自己保证：
- 每完成上面一个步骤，就把进度追加写到本目录 `PROGRESS.md`（做了什么、当前分支/提交、下一步）。
- 若你能查到自己的额度，剩余 ≤5% 时开始准备交接，≤3% 时立即停新工作。
- 一旦遇到额度/限流/配额类报错（usage limit / rate limit / quota），立刻停止编码，写本目录 `HANDOFF.md`（目标、分支、HEAD、已完成、未完成、验证结果、下一步）和可直接粘贴的 `PROMPT.md`，然后退出。

## 结束汇报（中文）
做了什么、分支/提交/PR 链接、各验证命令结果、是否合并、剩余事项。
