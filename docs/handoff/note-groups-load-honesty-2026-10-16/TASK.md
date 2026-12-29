# 任务：笔记分组加载失败不假装「全部未分组」（规划：五狗；执行：ZCode）

仓库 /Users/k/Documents/ZCode/Organize，基线 master `b6c6b3c`（#354 已合并）。只做下面这一件事，不要扩大范围。

## 背景
`migration-plan.md`「笔记列表与树」行；`docs/design/note-edit-audit-2026-10-16.md` 与 `docs/handoff/codex-resume-2026-10-16/HANDOFF.md` 登记的列表遗留：**拖组 / 自动归组 / 标签条**相关体验。置顶收藏诚实提示（#354）已合；本轮只收口分组**加载失败是否撒谎**，不碰拖放 UX 重做、自动归组算法、跨 tab 并发新建（后者需 DB 约束，另开任务）。

已观察到的问题（开工时再实盘确认）：

1. `apps/web/hooks/use-note-groups.ts` 的 `reload`：`loadNoteGroups` 抛错时在 catch 里 `setGroups([])` + `setMembership(new Map())`，把**任意失败**（网络、RLS、短暂 5xx、查询超时）都伪装成「没有任何分组、全部未分组」。若用户之前已有分组筛选/归属，失败后分组条与筛选会突然变空/全进未分组，且无错误提示——加载失败在撒谎。
2. 注释写的是「分组表不可用（未迁移等）时退化」；未迁移与瞬时失败应区分：前者可空态，后者应保留旧 `groups`/`membership` 并诚实提示。
3. `runGroupOp` / 自动归组应用失败已有 destructive toast，本轮不要顺手改拖放、自动归组提案逻辑；只保证**读路径**诚实，必要时给 reload 失败加可测纯辅助。

## 目标
分组状态**加载失败**不表现为「清空全部分组与归属」；已成功加载过的数据在失败时应保留；用户能看到明确中文提示（如「分组加载失败」），并可再次触发刷新（若现有 `NOTE_GROUPS_CHANGED` / 页面重挂载已够用，可不新做按钮，但至少要有 toast 且不撒谎）。不改 `note_groups` / `note_group_members` 表结构、RLS、拖放交互、自动归组 API、并发新建。

## 执行步骤（按顺序，一步做完再做下一步）
1. `git checkout master && git pull origin master`，确认 HEAD 为 `b6c6b3c` 或更新；`git checkout -b fix/note-groups-load-honesty`。
2. 读 `apps/web/hooks/use-note-groups.ts`、`apps/web/lib/notes/groups.ts` 的 `loadNoteGroups`，以及列表页如何消费 `groups`/`membership`。把「失败时 UI 是否撒谎」的结论写进 `docs/handoff/note-groups-load-honesty-2026-10-16/PROGRESS.md`。
3. 最小修复（优先抽可测纯逻辑，再接线）：
   a) 抽出例如 `nextGroupsStateAfterLoad({ previous, result })`：成功用新 state；失败返回 previous 的副本（或明确「keep」），**禁止**失败时无条件空 Map。
   b) `use-note-groups.ts`：catch 里保留旧 `groups`/`membership`；已 `loaded` 过的失败弹 destructive toast「分组加载失败」（可用现有 `toast`）；**首次**加载且从未成功过时，可保持空态但须区分「真的没有分组」与「加载失败」（至少 toast；若能把 `error`/`loadError` 暴露给调用方更好，但不要大改列表页结构）。
   c) 真正「表不存在/未迁移」若能从错误信息可靠识别，可继续空态退化，并在 PROGRESS 写清判定条件；识别不了就按普通失败保留旧值 + toast，不要误杀。
   d) 不要顺手改 `moveNotesToGroup`、自动归组 dialog、拖放、置顶收藏、并发新建。
4. 单测：给「加载失败不得清空已有 membership/groups」「成功才替换」写 vitest（纯函数即可）。现有相关测试保持全绿。
5. 本地验证并记录退出码：`corepack pnpm -C apps/web exec tsc --noEmit`、`corepack pnpm -C apps/web lint`、`corepack pnpm -C apps/web exec vitest run`。全部通过才继续。
6. 提交（如 `fix(notes): keep note groups when reload fails`），只 add 本次代码/测试文件（`docs/handoff/*` 保持未跟踪）；push 分支，`gh pr create`，正文写清问题、改法、测试。等 CI 全绿后 `gh pr merge --squash --delete-branch`，再 `git checkout master && git pull` 同步。CI 失败就看真实日志修；Docker Hub 限流等与改动无关的基础设施失败可重跑该 job；修不了就停下写交接。

## 禁止
不 force push、不直推 master、不改 3000/3200 端口上的服务、不动 .env、不写密钥、不改 DB schema/RLS、不做拖组 UX 重做/自动归组算法/跨 tab 新建、不改历史/评论/冲突模块、不做待办/画布。

## 额度与交接（必须遵守）
官方没有「额度降到 3%」的事件钩子，你要自己保证：
- 每完成上面一个步骤，就把进度追加写到 `docs/handoff/note-groups-load-honesty-2026-10-16/PROGRESS.md`（做了什么、当前分支/提交、下一步）。这样随时断掉下一个 Agent 都能接。
- 若你能查到自己的额度，剩余 ≤5% 时开始准备交接，≤3% 时立即停新工作。
- 一旦遇到额度/限流/配额类报错，立刻停止编码，写 `docs/handoff/note-groups-load-honesty-2026-10-16/HANDOFF.md`（目标、分支、HEAD、已完成、未完成、验证结果、下一步）和可直接粘贴的 `PROMPT.md`，然后退出。

## 结束汇报（中文）
做了什么、分支/提交/PR 链接、各验证命令结果、是否合并、剩余事项。
