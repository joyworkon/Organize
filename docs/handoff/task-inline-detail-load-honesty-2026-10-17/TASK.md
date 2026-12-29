# 任务：任务工作台侧栏详情（TaskInlineDetail）次要数据加载失败时诚实提示（规划：五狗；执行：ZCode）

仓库 /Users/k/Documents/ZCode/Organize，基线 master `e4f275a`（#367 已合并）。只做下面这一件事，不要扩大范围。

## 背景
`docs/design/migration-plan.md` 测试矩阵「data & network」要求：失败可重试、无假空状态。#367 已修好独立任务详情页 `app/(main)/tasks/[id]/page.tsx`，并新增纯函数模块 `apps/web/lib/tasks/task-detail-load.ts`（`failedTaskSecondarySections` + `taskSecondaryLoadErrorMessage`）。本轮把同样的修复用到任务工作台右侧的侧栏详情 `apps/web/components/tasks/task-inline-detail.tsx`（迁移计划「待办」行）。

现状（请先核对）：
- `loadChildren()`（约 126–139 行）用 `Promise.all` 并行查 5 个次要数据：`task_checklists`、`task_activities`、`task_attachments`、`task_tags`、`tags`，**只解构 `data`，从不检查 `error`**：任一失败都被当成空数组，侧栏显示没有子任务/附件/标签，动态区显示「暂无动态」（约 371 行），用户以为真的为空。
- `useEffect([task.id])`（约 141–147 行）切换任务时调 `loadChildren()`，**没有防止旧请求晚到覆盖新任务数据**；`loadChildren()` 还在加标签后（约 200 行）、上传附件后（约 270 行）被调用。

## 目标
1. 次要数据任一失败：侧栏照常显示任务本身；在侧栏 header（`<header className="flex h-16 ...">`）下方显示一条 `role="alert"` 的简短提示，列出失败部分（复用 `taskSecondaryLoadErrorMessage`，如「子任务、附件加载失败，显示的内容可能不完整」）+「重试」按钮（点击重新调用 `loadChildren()`）。
2. 同一任务内的重载（重试、加标签后、上传后）若某部分失败：**不要用空数组覆盖该部分上一次成功的数据**；成功的部分照常替换。
3. 切换到另一个任务（`task.id` 变化）时：先清空失败列表，并把子任务/动态/附件重置为 `[]`、标签重置为 `task.tags || []`，**绝不能把上一个任务的数据留给新任务**；新任务的某部分首次加载失败则保持这个初始值 + 显示提示。
4. 防旧请求覆盖：用 ref 记录当前 `task.id`（或自增请求号），`loadChildren` 结果返回时若已不是当前任务/最新请求，直接丢弃（不 setState）。
5. 全部成功时渲染与现在完全一致。

## 执行步骤（按顺序，一步做完再做下一步）
1. `git checkout master && git pull origin master`，确认 HEAD 为 `e4f275a` 或更新；`git checkout -b fix/task-inline-detail-load-honesty`。
2. 读并核对上面 2 点现状，逐条把「是否属实」写进 `docs/handoff/task-inline-detail-load-honesty-2026-10-17/PROGRESS.md`。
3. 最小诚实修复（只改 `task-inline-detail.tsx`，必要时给 `lib/tasks/task-detail-load.ts` 追加小的纯函数，不改其已有导出的行为）：
   a) `loadChildren` 改为解构完整结果对象，调用 `failedTaskSecondarySections(...)` 得到失败列表，存入新 state（如 `secondaryLoadFailures`）；只对成功部分 setState（标签要求 `task_tags` 与 `tags` 都成功才替换）。
   b) 加旧请求丢弃（目标 4）和切任务重置（目标 3）。
   c) 渲染：失败列表非空时在 header 下方显示 `role="alert"` 红色提示（`text-destructive`，`border-destructive/30 bg-destructive/10`）+「重试」按钮（`Button variant="outline" size="sm"`，最小高度 44px，写法与 #367 详情页重试按钮一致：`min-h-11 px-2.5 text-xs md:min-h-11`）。
   d) 不改 `globals.css` 已有规则。
   e) **勿做**：不改 `toggleChecklist`、离线队列（`enqueueTaskOp`/回放）、加标签/建副本/存模板/建便签/上传附件的逻辑本身（只是它们调用的 `loadChildren` 变了）、`onUpdate`/`onDelete` 调用、标题/描述保存；不改 `app/(main)/tasks/page.tsx` 和 `app/(main)/tasks/[id]/page.tsx`；不改 DB schema/RLS/RPC。
4. 单测：若给 `task-detail-load.ts` 加了新纯函数（例如「按成功/失败合并新旧数据」或「判断响应是否过期」），在 `task-detail-load.test.ts` 追加用例。另外尽量为 `TaskInlineDetail` 加一个低成本组件测试（mock `createClient`，覆盖：某查询返回 error 时出现 `role="alert"` 和「重试」；点重试成功后提示消失）。若 mock 成本过高可不加，但必须在 PROGRESS.md 写明理由，并确保逻辑已抽到纯函数被覆盖。
5. 本地验证并记录退出码（仓库根目录跑）：`corepack pnpm -C apps/web exec tsc --noEmit`、`corepack pnpm -C apps/web lint`、`corepack pnpm -C apps/web exec vitest run`。全部通过才继续。
6. 提交（如 `fix(tasks): surface secondary load failures in inline task detail`），只 add 本次代码/测试文件（`docs/handoff/*` 保持未跟踪）；push 分支，`gh pr create`，正文写清问题、改法、测试。等 CI 全绿后 `gh pr merge --squash --delete-branch`，再 `git checkout master && git pull` 同步。CI 失败就看真实日志修；Docker Hub 限流或与改动无关的已知时序 flake 可只重跑该 job 一次，并在 PROGRESS.md 写明判定依据；修不了就停下写交接。

## 禁止
不 force push、不直推 master、不改 3000/3200 端口上的服务、不动 .env、不写密钥、不改 DB schema/RLS、不改任何 RPC SQL、不做画布、不做跨 tab 并发新建。

## 额度与交接（必须遵守）
官方没有「额度降到 3%」的事件钩子，你要自己保证：
- 每完成上面一个步骤，就把进度追加写到 `docs/handoff/task-inline-detail-load-honesty-2026-10-17/PROGRESS.md`（做了什么、当前分支/提交、下一步）。这样随时断掉下一个 Agent 都能接。
- 若你能查到自己的额度，剩余 ≤5% 时开始准备交接，≤3% 时立即停新工作。
- 一旦遇到额度/限流/配额类报错，立刻停止编码，写 `docs/handoff/task-inline-detail-load-honesty-2026-10-17/HANDOFF.md`（目标、分支、HEAD、已完成、未完成、验证结果、下一步）和可直接粘贴的 `PROMPT.md`，然后退出。

## 结束汇报（中文）
做了什么、分支/提交/PR 链接、各验证命令结果、是否合并、剩余事项。
