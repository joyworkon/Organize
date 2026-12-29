# 任务：任务依赖面板（TaskDependencies）加载失败时诚实提示（规划：五狗；执行：ZCode）

仓库 /Users/k/Documents/ZCode/Organize，基线 master `1c4791f`（#368 已合并）。只做下面这一件事，不要扩大范围。

## 背景
`docs/design/migration-plan.md` 测试矩阵「data & network」要求：失败可重试、无假空状态。#367/#368 已修好任务详情页和任务工作台侧栏的次要数据加载。两处都内嵌同一个依赖面板 `apps/web/components/tasks/task-dependencies.tsx`（`app/(main)/tasks/[id]/page.tsx` 约 915 行、`components/tasks/task-inline-detail.tsx` 约 389 行），它自己加载数据，还没有修。本轮只修这个组件（迁移计划「待办」行：子任务和依赖行为不变）。

现状（请先核对）：
- `load()`（约 27–41 行）用 `Promise.all` 并行查 `tasks` 和 `task_dependencies`，**只解构 `data`，从不检查 `error`**：任一失败都被当成空数组，面板显示「暂无前置任务」「暂无后置任务」，下拉里也没有候选任务，用户以为真的没有依赖。
- 阻塞徽标「被 N 项阻塞」也依赖这两份数据，失败时会消失，用户误以为没有阻塞。
- `useEffect([task.id])`（约 43–48 行）切换任务时调 `load()`，**没有防止旧请求晚到覆盖新任务的数据**；`load()` 还在添加依赖、移除依赖成功后被调用。

## 目标
1. 任一查询失败：在面板标题行下方显示一条 `role="alert"` 的简短提示，说明哪部分失败（如「任务列表加载失败，依赖关系可能不完整」「依赖关系加载失败，显示的内容可能不完整」，两项都失败就合并成一句）+「重试」按钮（点击重新调用 `load()`）。
2. 依赖关系（`task_dependencies`）没有成功加载过时：**不要显示「暂无前置任务」「暂无后置任务」这种假空状态**，改为显示「依赖关系暂时无法加载」之类的中性文字；同时禁用添加按钮和下拉（避免在数据不全时加依赖，`wouldCreateTaskDependencyCycle` 需要完整依赖数据才可靠）。
3. 同一任务内的重载（重试、添加/移除依赖后）若某部分失败：**不要用空数组覆盖该部分上一次成功的数据**；成功的部分照常替换。
4. 切换到另一个任务（`task.id` 变化）时：清空失败状态，把 `tasks`/`dependencies` 重置为 `[]` 并标记为「未加载」，**绝不能把上一个任务的数据留给新任务**。
5. 防旧请求覆盖：用自增请求号（写法参考 #368 的 `task-inline-detail.tsx`），`load` 结果返回时若不是最新请求，直接丢弃（不 setState）。
6. 全部成功时渲染与现在完全一致。

## 执行步骤（按顺序，一步做完再做下一步）
1. `git checkout master && git pull origin master`，确认 HEAD 为 `1c4791f` 或更新；`git checkout -b fix/task-dependencies-load-honesty`。
2. 读并核对上面 3 点现状，逐条把「是否属实」写进 `docs/handoff/task-dependencies-load-honesty-2026-10-17/PROGRESS.md`。
3. 最小诚实修复（只改 `components/tasks/task-dependencies.tsx`；如需纯函数可放进 `lib/tasks/dependencies.ts` 末尾或新建 `lib/tasks/dependencies-load.ts`，不改已有导出的行为）：
   a) `load` 改为解构完整结果对象，分别判断两项 `error`；只对成功部分 setState，并记录「是否成功加载过」（如 `dependenciesLoaded`、`tasksLoaded`）和失败列表。
   b) 加自增请求号丢弃过期响应（目标 5）和切任务重置（目标 4）。
   c) 渲染：失败列表非空时显示 `role="alert"` 红色提示（`text-destructive`，`border-destructive/30 bg-destructive/10`）+「重试」按钮（`Button variant="outline" size="sm"`，`min-h-11 px-2.5 text-xs md:min-h-11`，与 #367/#368 一致）；依赖未加载成功时按目标 2 替换空状态文字并禁用添加。
   d) 添加依赖、移除依赖成功后的 `load()` 和 `organize:tasks-changed` 事件保持不变；**勿做**：不改 RPC `add_task_dependency`/`remove_task_dependency` 的调用参数与 toast；不改 `getTaskDependencyView`、`wouldCreateTaskDependencyCycle` 的逻辑；不改 `task-inline-detail.tsx`、`app/(main)/tasks/[id]/page.tsx`、`app/(main)/tasks/page.tsx`；不改 DB schema/RLS/RPC；不改 `globals.css` 已有规则。
4. 测试：新增 `components/tasks/task-dependencies.test.tsx` 组件测试（mock `@/lib/supabase/client` 的 `createClient` 和 `next/navigation` 的 `useRouter`，写法参考 `task-inline-detail.test.tsx`），至少覆盖：(1) `task_dependencies` 返回 error 时出现 `role="alert"`「重试」，且不出现「暂无前置任务」；(2) 点重试成功后提示消失、显示真实依赖；(3) 重载失败不覆盖上次成功的数据；(4) 切任务后旧任务数据被清空；(5) 晚到的过期响应被丢弃。若加了纯函数，在对应 `.test.ts` 补用例。
5. 本地验证并记录退出码（仓库根目录跑）：`corepack pnpm -C apps/web exec tsc --noEmit`、`corepack pnpm -C apps/web lint`、`corepack pnpm -C apps/web exec vitest run`。全部通过才继续。
6. 提交（如 `fix(tasks): surface dependency panel load failures`），只 add 本次代码/测试文件（`docs/handoff/*` 保持未跟踪）；push 分支，`gh pr create`，正文写清问题、改法、测试。等 CI 全绿后 `gh pr merge --squash --delete-branch`，再 `git checkout master && git pull` 同步。CI 失败就看真实日志修；Docker Hub 限流或与改动无关的已知时序 flake（如 collab-e2e 同步块双浏览器、dashboard 768px 断点）可只重跑该 job 一次，并在 PROGRESS.md 写明判定依据；修不了就停下写交接。

## 禁止
不 force push、不直推 master、不改 3000/3200 端口上的服务、不动 .env、不写密钥、不改 DB schema/RLS、不改任何 RPC SQL、不做画布、不做跨 tab 并发新建。

## 额度与交接（必须遵守）
官方没有「额度降到 3%」的事件钩子，你要自己保证：
- 每完成上面一个步骤，就把进度追加写到 `docs/handoff/task-dependencies-load-honesty-2026-10-17/PROGRESS.md`（做了什么、当前分支/提交、下一步）。这样随时断掉下一个 Agent 都能接。
- 若你能查到自己的额度，剩余 ≤5% 时开始准备交接，≤3% 时立即停新工作。
- 一旦遇到额度/限流/配额类报错，立刻停止编码，写 `docs/handoff/task-dependencies-load-honesty-2026-10-17/HANDOFF.md`（目标、分支、HEAD、已完成、未完成、验证结果、下一步）和可直接粘贴的 `PROMPT.md`，然后退出。

## 结束汇报（中文）
做了什么、分支/提交/PR 链接、各验证命令结果、是否合并、剩余事项。
