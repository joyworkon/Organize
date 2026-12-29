# 任务：分组条消费 loadError，加载失败有内联错误态（规划：五狗；执行：ZCode）

仓库 /Users/k/Documents/ZCode/Organize，基线 master `43f1431`（#355 已合并）。只做下面这一件事，不要扩大范围。

## 背景
`migration-plan.md`「笔记列表与树」行；#355 已让 `useNoteGroups` 在加载失败时保留旧 groups/membership，并暴露 `loadError` + destructive toast。`docs/handoff/note-groups-load-honesty-2026-10-16/PROGRESS.md` 登记的接续项：**列表页目前未消费新增的 `loadError`**——失败时只有 toast，分组条旁没有持久内联提示，也没有就地「重试」入口（toast 会消失）。本轮只收口这一条；不碰拖组 UX 重做、自动归组算法、跨 tab 并发新建（需 DB 唯一约束）。

## 目标
笔记列表页在分组加载失败且 `loadError` 非空时，在 `NoteGroupsBar` 附近展示明确中文内联错误（如「分组加载失败」+ 简短原因），并提供可点的「重试」调用现有 `reload`；成功或表缺失退化时不显示该条。侧栏若方便可同样消费 `loadError`（可选，不强制大改侧栏布局）。不改表结构 / RLS / toast 去重逻辑 / 拖放 / 自动归组。

## 执行步骤（按顺序，一步做完再做下一步）
1. `git checkout master && git pull origin master`，确认 HEAD 为 `43f1431` 或更新；`git checkout -b fix/note-groups-bar-load-error`。
2. 读 `apps/web/hooks/use-note-groups.ts`（确认 `loadError` / `reload` 语义）、`apps/web/app/(main)/notes/page.tsx` 里对 `useNoteGroups` 与 `NoteGroupsBar` 的接线、`apps/web/components/notes/note-groups-bar.tsx`。把「当前失败时用户能看到什么」写进 `docs/handoff/note-groups-bar-load-error-2026-10-16/PROGRESS.md`。
3. 最小接线（优先可测纯辅助，再接线）：
   a) 页面解构 `loadError` 与 `reload`（注意：页面已有笔记列表自己的 `loadError` state——**必须改名**，例如 `groupsLoadError`，避免变量遮蔽）。
   b) 当 `groupsLoadError` 非空：在 `NoteGroupsBar` 上方或下方渲染一小条错误区（destructive/muted 文案即可，对齐资料库/待办列表失败态的密度），含「重试」按钮 → `void reload()`；不要再额外弹第二套 toast（hook 里已有）。
   c) 可选：给 `NoteGroupsBar` 增加可选 props（如 `error` / `onRetry`）把错误条收进组件内部——若改组件，保持无 error 时 UI 与现在一致。
   d) 不要顺手改拖放、自动归组、置顶收藏、并发新建、侧栏树结构（侧栏若只加一行小错误文案可以，但不要重构）。
4. 单测：若抽了纯函数（例如「是否显示分组错误条」），写 vitest；否则至少保证现有 `groups.test.ts` / hook 相关测试全绿。不要为了测而去大 mock 整页。
5. 本地验证并记录退出码：`corepack pnpm -C apps/web exec tsc --noEmit`、`corepack pnpm -C apps/web lint`、`corepack pnpm -C apps/web exec vitest run`。全部通过才继续。
6. 提交（如 `fix(notes): show inline retry when note groups fail to load`），只 add 本次代码/测试文件（`docs/handoff/*` 保持未跟踪）；push 分支，`gh pr create`，正文写清问题、改法、测试。等 CI 全绿后 `gh pr merge --squash --delete-branch`，再 `git checkout master && git pull` 同步。CI 失败就看真实日志修；Docker Hub 限流等与改动无关的基础设施失败可重跑该 job；修不了就停下写交接。

## 禁止
不 force push、不直推 master、不改 3000/3200 端口上的服务、不动 .env、不写密钥、不改 DB schema/RLS、不做拖组 UX 重做/自动归组算法/跨 tab 新建、不改历史/评论/冲突模块、不做待办/画布。

## 额度与交接（必须遵守）
官方没有「额度降到 3%」的事件钩子，你要自己保证：
- 每完成上面一个步骤，就把进度追加写到 `docs/handoff/note-groups-bar-load-error-2026-10-16/PROGRESS.md`（做了什么、当前分支/提交、下一步）。这样随时断掉下一个 Agent 都能接。
- 若你能查到自己的额度，剩余 ≤5% 时开始准备交接，≤3% 时立即停新工作。
- 一旦遇到额度/限流/配额类报错，立刻停止编码，写 `docs/handoff/note-groups-bar-load-error-2026-10-16/HANDOFF.md`（目标、分支、HEAD、已完成、未完成、验证结果、下一步）和可直接粘贴的 `PROMPT.md`，然后退出。

## 结束汇报（中文）
做了什么、分支/提交/PR 链接、各验证命令结果、是否合并、剩余事项。
