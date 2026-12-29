# 任务：笔记列表置顶/收藏失败如实提示与收藏加载不撒谎（规划：五狗；执行：ZCode）

仓库 /Users/k/Documents/ZCode/Organize，基线 master `2a7960c`（#353 已合并）。只做下面这一件事，不要扩大范围。

## 背景
`migration-plan.md`「笔记列表与树」行；`docs/design/note-edit-audit-2026-10-16.md` 与 `docs/handoff/codex-resume-2026-10-16/HANDOFF.md` 登记的列表遗留：**置顶 / 收藏失败提示是否如实**。历史/冲突/评论可靠性链（#349–#353）已合；本轮只收口列表侧这一条，不碰拖组/自动归组/跨 tab 并发新建（后者需 DB 约束，另开任务）。

已观察到的问题（开工时再实盘确认）：

1. `apps/web/app/(main)/notes/page.tsx` 的 `loadFavorites`：查询失败时仍 `setFavoritedIds(new Set((data || []).map(...)))`，会把失败当成「全部未收藏」，星星被清空——加载失败在撒谎。
2. `togglePin` 已有失败回滚 +「置顶失败/取消置顶失败」toast，需核对离线/网络错误路径是否仍如实。
3. `toggleFavoriteById`（Context 批量路径）与 `note-card.tsx` 单卡回退路径：写失败应 destructive toast，且 UI 不得停在错误的已收藏/未收藏态；成功文案与失败文案区分清楚（不要只用含糊的「操作失败」若能标明「收藏失败」/「取消收藏失败」）。

## 目标
收藏状态**加载失败**不表现为「全员未收藏」；置顶/收藏**写入失败**有明确中文提示且列表/星星与服务器一致（失败则回滚或根本不乐观切换）。不改 favorites / notes 表结构、RLS、拖拽分组、自动归组、标签条、并发新建。

## 执行步骤（按顺序，一步做完再做下一步）
1. `git checkout master && git pull origin master`，确认 HEAD 为 `2a7960c` 或更新；`git checkout -b fix/notes-favorite-pin-honesty`。
2. 读 `apps/web/app/(main)/notes/page.tsx` 中 `loadFavorites` / `togglePin` / `toggleFavoriteById`，以及 `apps/web/components/notes/note-card.tsx` 中收藏/置顶相关逻辑。把「失败时 UI 是否撒谎」的结论写进 `docs/handoff/notes-favorite-pin-2026-10-16/PROGRESS.md`。
3. 最小修复（优先抽可测纯逻辑，再接线）：
   a) `loadFavorites`：查询 error 时**不要**用空 Set 覆盖现有 `favoritedIds`；可保留旧值，并用 toast（或列表级非阻塞提示）说明「收藏状态加载失败」（文案自定但须诚实）。成功时再 `setFavoritedIds`。
   b) `toggleFavoriteById` + 卡片回退路径：delete/insert 失败必须提示「收藏失败」或「取消收藏失败」；成功才改 `favoritedIds` / 本地 `isFavorited`。若现有 catch 已够用，只收紧文案与回归测试。
   c) `togglePin`：确认失败回滚 + toast 仍正确；若缺离线/网络分支的诚实提示，只补提示与回滚，不改置顶数据合同。
   d) 不要顺手改拖组、自动归组、多选删除、并发新建。
4. 单测：给「加载失败不得清空收藏 Set」「toggle 失败不改 favoritedIds」等抽纯函数或对现有 helper 写 vitest。现有相关测试保持全绿。
5. 本地验证并记录退出码：`corepack pnpm -C apps/web exec tsc --noEmit`、`corepack pnpm -C apps/web lint`、`corepack pnpm -C apps/web exec vitest run`。全部通过才继续。
6. 提交（如 `fix(notes): keep favorite state honest on load and toggle failures`），只 add 本次代码/测试文件（`docs/handoff/*` 保持未跟踪）；push 分支，`gh pr create`，正文写清问题、改法、测试。等 CI 全绿后 `gh pr merge --squash --delete-branch`，再 `git checkout master && git pull` 同步。CI 失败就看真实日志修；Docker Hub 限流等与改动无关的基础设施失败可重跑该 job；修不了就停下写交接。

## 禁止
不 force push、不直推 master、不改 3000/3200 端口上的服务、不动 .env、不写密钥、不改 DB schema/RLS、不做拖组/自动归组/跨 tab 新建、不改历史/评论/冲突模块、不做待办/画布。

## 额度与交接（必须遵守）
官方没有「额度降到 3%」的事件钩子，你要自己保证：
- 每完成上面一个步骤，就把进度追加写到 `docs/handoff/notes-favorite-pin-2026-10-16/PROGRESS.md`（做了什么、当前分支/提交、下一步）。这样随时断掉下一个 Agent 都能接。
- 若你能查到自己的额度，剩余 ≤5% 时开始准备交接，≤3% 时立即停新工作。
- 一旦遇到额度/限流/配额类报错，立刻停止编码，写 `docs/handoff/notes-favorite-pin-2026-10-16/HANDOFF.md`（目标、分支、HEAD、已完成、未完成、验证结果、下一步）和可直接粘贴的 `PROMPT.md`，然后退出。

## 结束汇报（中文）
做了什么、分支/提交/PR 链接、各验证命令结果、是否合并、剩余事项。
