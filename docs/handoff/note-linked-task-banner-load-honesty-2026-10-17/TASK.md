# 任务：笔记页「关联任务」横幅加载失败不谎报、计数如实（规划：五狗；执行：ZCode）

仓库 /Users/k/Documents/ZCode/Organize，基线 master `ec350a7`（#362 已合并）。只做下面这一件事，不要扩大范围。

## 背景
`migration-plan.md`「笔记编辑/状态」行；笔记详情页标题下方的 `LinkedTaskBanner`（`apps/web/components/notes/linked-task-banner.tsx`，挂载点 `app/(main)/notes/[id]/page.tsx` 约 1691 行）。前几轮已把分组/标签/历史/反链/关联阅读的「加载失败不撒谎」收口（#355–#362，可参考 `apps/web/lib/notes/backlinks-load.ts`、`backlinks-related-load.ts` 的写法）。本轮收口这个横幅。

现状（请先核对）：
- `load()` 只取 `data`，忽略 `error`：查询失败时 `setTasks([])` → 组件 `return null`。**网络/服务端错误被谎报成「这篇笔记没有关联任务」**，且没有重试入口。
- 失败时会把上一次成功拿到的任务列表清空。
- 切换 `noteId` 时不先清旧列表：新笔记加载完成前，可能短暂显示上一篇笔记的关联任务。
- 查询用 `.limit(3)`，文案「等 {tasks.length} 个」最多只会显示「等 3 个」，**真实关联任务多于 3 个时计数是错的**。

## 目标
加载失败时：横幅不消失、不显示成「没有关联任务」，而是显示一条简短中文错误提示（如「关联任务加载失败」）+「重试」按钮；有上次成功数据时保留旧列表并提示是旧数据。真·0 条（查询成功且为空）仍然不渲染（保持原行为）。切笔记不串数据。「等 N 个」显示真实总数。不改 DB schema/RLS、不改任何 RPC/SQL、不改 tasks 表、不改其它面板。

## 执行步骤（按顺序，一步做完再做下一步）
1. `git checkout master && git pull origin master`，确认 HEAD 为 `ec350a7` 或更新；`git checkout -b fix/note-linked-task-banner-load-honesty`。
2. 读并核对 `apps/web/components/notes/linked-task-banner.tsx` 与 `app/(main)/notes/[id]/page.tsx` 的挂载点，把上面 4 点「是否属实」逐条写进 `docs/handoff/note-linked-task-banner-load-honesty-2026-10-17/PROGRESS.md`。
3. 最小诚实修复（先纯函数，再接线；改动保持小）：
   a) 新建纯函数文件 `apps/web/lib/notes/linked-task-banner-load.ts`，例如：
      - `nextLinkedTasksAfterLoad({ previous, data, error, count })` → `{ tasks, total, loadError }`：成功 → 用新数据，`total` 取 `count`（count 为 null 时退回 `data.length`），`loadError=null`；失败 → 保留 `previous` 的 tasks/total，`loadError=LINKED_TASKS_LOAD_ERROR_MESSAGE`。
      - `shouldHideLinkedTaskBanner({ tasks, loadError })` → 只有 `tasks.length===0 && !loadError` 时为真。
      - `linkedTasksOverflowLabel(total, shown)` → `total > shown` 时返回 `等 ${total} 个`，否则 null。
      - 文案常量 `LINKED_TASKS_LOAD_ERROR_MESSAGE = "关联任务加载失败"`。
   b) 改 `LinkedTaskBanner`：查询加 `{ count: "exact" }`（只改 select 选项，不改表/条件/排序；limit 保持 3）；读取 `error`；用 (a) 计算状态；失败时在横幅里显示 `role="alert"` 的简短红色提示 +「重试」按钮（递增一个 `retryCount` state 触发重新加载即可）；有旧数据时提示后面加「，显示的是上次加载结果」之类的简短说明。保持现有样式类和链接行为不变。
   c) `noteId` 变化时先清空 tasks / total / loadError 再加载（previous 用 ref 读取，避免 effect 闭包拿到旧值——#362 就踩过这个坑）。保留 `active` 防过期响应。
   d) **勿做**：不改 tasks 表或任何 SQL/RPC；不改 `Backlinks` / 历史 / 分组 / 标签 / 评论；不改 page.tsx 的其它逻辑（挂载点 props 不变）；不做待办页面、画布、跨 tab 并发新建。
4. 单测：`apps/web/lib/notes/linked-task-banner-load.test.ts`，至少覆盖：成功替换且 total 取 count；count 为 null 时退回 data.length；失败保留 previous 并设置 loadError；首次失败 tasks 为空但 `shouldHideLinkedTaskBanner` 为假；成功且为空时为真；`linkedTasksOverflowLabel` 在 total>shown / total<=shown 两种情况。`page.test.tsx` 里对该组件的 mock 不要改坏。
5. 本地验证并记录退出码：`corepack pnpm -C apps/web exec tsc --noEmit`、`corepack pnpm -C apps/web lint`、`corepack pnpm -C apps/web exec vitest run`。全部通过才继续。
6. 提交（如 `fix(notes): keep linked task banner honest when tasks fail to load`），只 add 本次代码/测试文件（`docs/handoff/*` 保持未跟踪）；push 分支，`gh pr create`，正文写清问题、改法、测试。等 CI 全绿后 `gh pr merge --squash --delete-branch`，再 `git checkout master && git pull` 同步。CI 失败就看真实日志修；Docker Hub 限流或已知时序 flake（如 `e2e/dashboard-workflows.spec.ts:62` 768px 断点）等与改动无关的失败可只重跑该 job 一次，并在 PROGRESS.md 写明判定依据；修不了就停下写交接。

## 禁止
不 force push、不直推 master、不改 3000/3200 端口上的服务、不动 .env、不写密钥、不改 DB schema/RLS、不改任何 RPC SQL、不做待办/画布、不做跨 tab 并发新建。

## 额度与交接（必须遵守）
官方没有「额度降到 3%」的事件钩子，你要自己保证：
- 每完成上面一个步骤，就把进度追加写到 `docs/handoff/note-linked-task-banner-load-honesty-2026-10-17/PROGRESS.md`（做了什么、当前分支/提交、下一步）。这样随时断掉下一个 Agent 都能接。
- 若你能查到自己的额度，剩余 ≤5% 时开始准备交接，≤3% 时立即停新工作。
- 一旦遇到额度/限流/配额类报错，立刻停止编码，写 `docs/handoff/note-linked-task-banner-load-honesty-2026-10-17/HANDOFF.md`（目标、分支、HEAD、已完成、未完成、验证结果、下一步）和可直接粘贴的 `PROMPT.md`，然后退出。

## 结束汇报（中文）
做了什么、分支/提交/PR 链接、各验证命令结果、是否合并、剩余事项。
