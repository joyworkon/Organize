# 任务：标签详情页条目加载失败被静默吞掉——关联/实体查询失败显示「该分类下暂无内容」（规划：五狗；执行：ZCode）

仓库 /Users/k/Documents/ZCode/Organize，基线 master `56d5687`（#383 已合并）。只做下面这件事，不要扩大范围。

## 背景
`docs/design/migration-plan.md` 测试矩阵「data & network」：失败可重试、不假装成功、状态配文字。#381–#383 刚修完笔记列表 / 收藏夹 / 标签列表的同类问题。#383 明确把 `fetchTagDetail` 留给本卡。

规划方核查发现**标签详情**（选中某个标签后）`apps/web/app/(main)/tags/page.tsx` 的 `fetchTagDetail`（约 111–179 行）有问题：

1. 四个关联查询 `Promise.all([item_tags, note_tags, task_tags, lesson_tags])`（约 114–119 行）**只解构 `data`，不看 error**。失败时 `data` 为 null → `|| []` 得空 id 列表。
2. 四个实体查询 `Promise.all([reading_items, notes, tasks, lessons])`（约 126–139 行）同样**不看 error**；`task_tags`/`lesson_tags` 二次查询与 `tags` 全量查询（约 141–147 行）也不看 error。
3. 任意上述失败最终都会 `setDetailItems({ readings:[], notes:[], tasks:[], lessons:[] })`（约 170–175 行），加载结束后空态显示「该分类下暂无内容」（约 461–468 行），把加载失败伪装成「这个标签下真的没有内容」，还冲掉了上次成功加载的详情列表。

参考写法：同页已修好的 `fetchTags`（`loadError` + EmptyState「标签加载失败」+ outline 重试）、`favorites/page.tsx` + `favorites-load.ts`（部分类型失败时行内提示 + 重试）。

## 目标
1. **关联查询或实体查询任一类失败**：解构 error。失败时**不** `setDetailItems`（保留上次成功快照）；新增 state（如 `detailLoadError: string | null`），文案用 error.message，没有就用「加载标签内容失败」；在线时（`isOnline()`，`@/lib/offline/network`）弹 destructive toast「加载标签内容失败」（`toast` 来自 `@/hooks/use-toast`），离线不弹；`setDetailLoading(false)` 照常（现有 finally）。成功时清 `detailLoadError` 再写入新的 `detailItems`。
2. **渲染**：`detailLoading` 之后、列表渲染之前——若 `detailLoadError` 且当前可见分类下四类条目都为空，显示 `EmptyState`：`icon={TagIcon}`、`title="标签内容加载失败"`、`description={detailLoadError}`、`action={<Button variant="outline" onClick={() => selectedTag && void fetchTagDetail(selectedTag.id)}>重试</Button>}`。有旧列表时继续显示旧列表（toast 已提示），不要用「该分类下暂无内容」冒充。
   - 真成功且该分类下确实为空：维持现有 EmptyState「该分类下暂无内容」。
   - 可选（推荐）：有旧列表且 `detailLoadError` 时，在筛选条下方加一行 `role="alert"` 行内提示「标签内容加载失败」+ `variant="outline" size="sm"` 重试（与列表页 countsFailed 同款），避免 toast 消失后用户不知道还能重试。
3. **纯函数（便于单测）**：把「由关联/实体查询结果拼出 detailItems，并判定是否失败」抽到同目录新文件，例如 `apps/web/app/(main)/tags/tag-detail-load.ts`（函数名自定）。入参为各查询的 `{ data, error }`（空 id 时本就不发请求的分支用 `{ data: [] }` 或 `{ data: [], error: null }` 表示成功空集）。返回 `{ items: { readings, notes, tasks, lessons }, loadError: string | null }`：任一类关键 error 非空 → `loadError` 有值且 **不要**把 items 当成可信空集（调用方据此不 `setDetailItems`）；全部成功 → `loadError: null` 且 items 为拼装结果。任务/复盘上挂 tags 的拼装逻辑原样搬入（含 `allTagsForUser` → tagMap）。`allTagsForUser` / 二次 tag link 查询失败也应视为 `loadError`（否则任务/复盘会丢标签徽章，也算不诚实）。

## 执行步骤（按顺序，一步做完再做下一步）
1. `git checkout master && git pull origin master`（osxkeychain 挂起就用 `git -c 'credential.helper=!gh auth git-credential' pull origin master`），确认 HEAD 为 `56d5687` 或更新；`git checkout -b fix/tags-detail-load-honesty`。
2. 读 `apps/web/app/(main)/tags/page.tsx` 的 `fetchTagDetail` 与详情渲染（约 111–179、283–480 行），并参考同页 `fetchTags` 失败分支与 `favorites-load.ts`，逐条核对上面背景是否属实，写进 PROGRESS.md。若与描述不符（例如已被修过），停下写 PROGRESS.md + HANDOFF.md 退出，交给规划方。
3. 按「目标 1–3」做最小修改：改 `apps/web/app/(main)/tags/page.tsx`，新增 `tag-detail-load.ts` + `tag-detail-load.test.ts`。
   **勿做**：不改 `fetchTags` / `tag-counts.ts`（#383 已交付）、创建/编辑/删除（`handleCreate`/`handleEdit`/`handleDelete`）、筛选条视觉、`EmptyState`/`Button`/`TagBadge` 等共享组件、`@organize/shared` 类型、其它页面、DB schema/RLS/RPC、`globals.css`、布局。
4. 测试（不新装依赖，vitest）：在 `tag-detail-load.test.ts` 至少覆盖——四类关联+实体都成功时 items 正确（含任务/复盘挂 tags）；某一类关联 error → loadError 非空；某一类实体 error → loadError 非空；`allTags` 或二次 tag link error → loadError 非空；全部成功且无关联 id 时 items 为空数组且 loadError 为 null。页面层若不易单测，在 PROGRESS.md 写明原因并逐分支说明逻辑。已有测试全部保持通过。
5. 本地验证并把命令与退出码写进 PROGRESS.md（仓库根目录跑）：
   - `corepack pnpm -C apps/web exec tsc --noEmit`
   - `corepack pnpm -C apps/web lint`
   - `corepack pnpm -C apps/web exec vitest run`（记录 passed/skipped；基线 **1934 passed / 2 skipped**，只能多不能少，不能有失败）
   - **不要在本地跑 e2e**（会占用 3000 端口上的服务）。
6. 提交（如 `fix(tags): surface tag detail content load failures instead of empty state`），只 add 本次改动的代码/测试文件（`docs/handoff/*` 保持未跟踪）；push 分支（osxkeychain 挂起就用一次性 `git -c 'credential.helper=!gh auth git-credential' push -u origin <分支>`，不改全局配置），`gh pr create`，正文写清问题、改法、测试。
   等 CI 五项（verify/db-test/e2e-test/sw-e2e/collab-e2e）全绿后 `gh pr merge --squash --delete-branch`，再 `git checkout master && git pull` 同步。
   - CI 失败先看真实日志修；与改动无关的已知失败（collab-e2e synced-block 双浏览器 flake、Docker Hub 限流）可只重跑该 job 一次，并在 PROGRESS.md 写明判定依据；仍失败就停下写 HANDOFF.md 交给规划方。

## 禁止
不 force push、不直推 master、不改 3000/3200 端口上的服务、不动 .env、不写密钥、不改 DB schema/RLS/RPC SQL、不改其它无关文件、不做画布、不做跨 tab 并发新建。

## 额度与交接（必须遵守）
- 每完成一个步骤，就把进度追加写到 `docs/handoff/tags-detail-load-honesty-2026-10-17/PROGRESS.md`（做了什么、当前分支/提交、下一步）。
- 若你能查到自己的额度，剩余 ≤5% 时开始准备交接，≤3% 时立即停新工作。
- 一旦遇到额度/限流/配额类报错，立刻停止编码，写同目录 `HANDOFF.md`（目标、分支、HEAD、已完成、未完成、验证结果、下一步）和可直接粘贴的 `PROMPT.md`，然后退出。（BigModel 504 Gateway Timeout 是可重试的网络错误，不算额度问题。）

## 结束汇报（中文）
做了什么、分支/提交/PR 链接、各验证命令结果、CI 结果、是否合并、剩余事项。
