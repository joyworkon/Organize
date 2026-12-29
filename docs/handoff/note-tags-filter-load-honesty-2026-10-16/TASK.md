# 任务：标签筛选加载失败不假装「还没有标签」（规划：五狗；执行：ZCode）

仓库 /Users/k/Documents/ZCode/Organize，基线 master `4151012`（#358 已合并）。只做下面这一件事，不要扩大范围。

## 背景
`migration-plan.md`「笔记列表与树」行；`docs/handoff/codex-resume-2026-10-16/HANDOFF.md` 列表遗留「标签条」相关体验。拖组 UX（#357）、自动归组应用诚实（#358）、分组加载诚实（#355/#356）、置顶收藏诚实（#354）已合。

现状：`apps/web/components/tags/use-tags.ts` 的 `useAllTags()` 在 `fetch("/api/tags")` 非 ok 或抛错时**静默**（catch 空、非 ok 不 setTags），`loading` 变 false 后 `tags` 仍是 `[]`。`TagFilter`（笔记列表工具行）与侧栏标签区看到空数组就显示「还没有标签」——加载失败在撒谎。跨 tab 并发新建仍需 DB 约束，本轮不做。

## 目标
标签列表**加载失败**时：不表现为「还没有标签」；若此前已成功加载过则保留旧 `tags`；暴露 `loadError` + 可重试；筛选器空态文案区分「真的没有」与「加载失败」。不改 tags / note_tags 表结构、RLS、标签 CRUD API 语义、自动归组、拖组、并发新建。

## 执行步骤（按顺序，一步做完再做下一步）
1. `git checkout master && git pull origin master`，确认 HEAD 为 `4151012` 或更新；`git checkout -b fix/note-tags-filter-load-honesty`。
2. 读并核对真实路径，把「失败时 UI 是否撒谎」写进 `docs/handoff/note-tags-filter-load-honesty-2026-10-16/PROGRESS.md`：
   - `apps/web/components/tags/use-tags.ts`（`useAllTags`：ok / 非 ok / catch / MOCK_BACKEND 路径）
   - `apps/web/components/tags/tag-filter.tsx`（空态「还没有标签」）
   - 消费方（只读、改动保持最小）：`apps/web/app/(main)/notes/page.tsx` 的 `TagFilter`；可选对照侧栏 `apps/web/components/layout/sidebar.tsx`（同 hook，若只接线 `loadError`/`refresh` 可顺手诚实，但不要重构侧栏）
3. 最小诚实修复（优先可测纯辅助，再接线；改动保持小）：
   a) 抽出纯函数（建议 `apps/web/lib/tags/all-tags-load.ts` 或紧邻 use-tags 的 helper）：例如 `nextAllTagsAfterLoad(previous, result)`——成功替换；失败且有 previous → 保留 previous + failed；失败且无 previous → 空数组 + failed。可另加 `shouldShowTagsEmpty(tags, loadError, loading)` / `tagsEmptyMessage(...)`：仅在无错误且非 loading 且 tags 空时才是「还没有标签」；有 `loadError` 时用「标签加载失败」类文案。
   b) 改 `useAllTags`：维护 `lastSuccessRef`（或等价）；非 ok / catch / mock 路径失败时走 (a)，设 `loadError`（中文或 Error.message），**不要**在失败时无条件 `setTags([])` 清空已成功数据；返回 `{ tags, loading, loadError, refresh, setTags }`。成功时清 `loadError`。
   c) 改 `TagFilter`：增加可选 `loadError?: string | null`、`onRetry?: () => void`（或 `loading`）；有 `loadError` 时 Popover 内显示失败文案 +「重试」按钮（调用 `onRetry`/`refresh`），**不要**显示「还没有标签」。无错误且 options 空才显示「还没有标签」。
   d) 笔记列表页把 `loadError`/`refresh` 传给 `TagFilter`。侧栏若改动成本低可对齐空态，非必须。
   e) **勿做**：不改 `useResourceTags` 的 add/remove 乐观逻辑（除非为通过类型不得不改导出）；不改 `/api/tags` 路由实现；不改标签管理页 `/tags`；不做跨 tab 并发新建；不改 #355–#358 已合行为。
4. 单测：给 (a) 纯函数写 vitest（至少：成功替换、失败保留旧 tags、从未成功过的失败标记 failed、空态文案不在有 loadError 时出现）。文件放 `apps/web/lib/tags/all-tags-load.test.ts`（或与 helper 同目录）。不要为大 mock 整页而测。
5. 本地验证并记录退出码：`corepack pnpm -C apps/web exec tsc --noEmit`、`corepack pnpm -C apps/web lint`、`corepack pnpm -C apps/web exec vitest run`。全部通过才继续。
6. 提交（如 `fix(notes): keep tag filter honest when tags fail to load`），只 add 本次代码/测试文件（`docs/handoff/*` 保持未跟踪）；push 分支，`gh pr create`，正文写清问题、改法、测试。等 CI 全绿后 `gh pr merge --squash --delete-branch`，再 `git checkout master && git pull` 同步。CI 失败就看真实日志修；Docker Hub 限流等与改动无关的基础设施失败可重跑该 job；修不了就停下写交接。

## 禁止
不 force push、不直推 master、不改 3000/3200 端口上的服务、不动 .env、不写密钥、不改 DB schema/RLS、不做跨 tab 并发新建、不改历史/评论/冲突模块、不做待办/画布、不改自动归组算法与拖组 UX。

## 额度与交接（必须遵守）
官方没有「额度降到 3%」的事件钩子，你要自己保证：
- 每完成上面一个步骤，就把进度追加写到 `docs/handoff/note-tags-filter-load-honesty-2026-10-16/PROGRESS.md`（做了什么、当前分支/提交、下一步）。这样随时断掉下一个 Agent 都能接。
- 若你能查到自己的额度，剩余 ≤5% 时开始准备交接，≤3% 时立即停新工作。
- 一旦遇到额度/限流/配额类报错，立刻停止编码，写 `docs/handoff/note-tags-filter-load-honesty-2026-10-16/HANDOFF.md`（目标、分支、HEAD、已完成、未完成、验证结果、下一步）和可直接粘贴的 `PROMPT.md`，然后退出。

## 结束汇报（中文）
做了什么、分支/提交/PR 链接、各验证命令结果、是否合并、剩余事项。
