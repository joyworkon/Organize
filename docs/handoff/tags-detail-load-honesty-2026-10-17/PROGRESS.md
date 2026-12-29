# PROGRESS — tags-detail-load-honesty

## 步骤 1：同步 master + 建分支 ✅

- `git pull origin master` → Already up to date，HEAD = `56d5687`（与任务基线一致）。
- 已建分支 `fix/tags-detail-load-honesty`。
- 工作区干净（仅未跟踪的 docs/handoff/*，保持不 add）。

## 步骤 2：核对背景 ✅

读 `apps/web/app/(main)/tags/page.tsx` 全文（fetchTagDetail 约 111–179 行，详情渲染 281–474 行），逐条核对任务背景，**三条全部属实**：

1. 四个关联查询 `Promise.all`（114–119 行）只解构 `data`（`{ data: itemLinks }` 等），不看 error；失败时 data=null → `|| []` 得空 id 列表。
2. 四个实体查询（126–139 行）只取 `.data`；`task_tags`/`lesson_tags` 二次查询（141–146 行）与 `tags` 全量查询（147 行 `{ data: allTagsForUser }`）同样不看 error。
3. 任意失败最终仍 `setDetailItems({ readings:[], notes:[], tasks:[], lessons:[] })`（170–175 行）冲掉旧快照，加载结束后 461–468 行空态显示「该分类下暂无内容」，把加载失败伪装成「这个标签下真的没有内容」。

参考写法已读：同页 `fetchTags`（loadError + EmptyState「标签加载失败」+ outline 重试 + countsFailed 行内提示）、`tag-counts.ts`、`favorites/favorites-load.ts`（`ItemLoadResult<T>` + error 判定模式）。未被修过，按原计划执行。

## 步骤 3：实现 ✅

分支 `fix/tags-detail-load-honesty`（基于 56d5687）。改动三个文件：

1. **新增 `apps/web/app/(main)/tags/tag-detail-load.ts`**：纯函数 `buildTagDetailItems(results)`。入参为 11 个查询的 `{ data, error }`（四类关联 item/note/task/lessonLinks、四类实体 readings/notes/tasks/lessons、二次 tag link taskTagLinks/lessonTagLinks、全量 allTags）；返回 `{ items: TagDetailItems, loadError: string | null }`。任一查询 error 非空 → `loadError` 取第一个非空 error.message（无 message 兜底「加载标签内容失败」），items 不再可信；全部成功 → loadError null。任务/复盘挂 tags 的拼装逻辑（allTags→tagMap、二次 link 按实体分组、tagMap 未命中的 link 忽略）原样从页面搬入。
2. **新增 `apps/web/app/(main)/tags/tag-detail-load.test.ts`**：6 个用例——四类成功拼装正确（含任务/复盘 tags 徽章、未命中 link 忽略）；关联 error → loadError=error.message；实体 error → loadError 非空；allTags / taskTagLinks / lessonTagLinks error → loadError 非空；全部成功且无关联 id（含无 error 字段的 `{ data: [] }` 空集形状）→ items 全空 + loadError null；error.message 为空 → 默认文案兜底。
3. **改 `apps/web/app/(main)/tags/page.tsx`**：
   - `fetchTagDetail` 全部 11 个查询改为完整 `{ data, error }` 解构，交给 `buildTagDetailItems` 拼装；失败分支：`setDetailLoadError(loadError)`、在线时（`isOnline()`）destructive toast「加载标签内容失败」、**不** `setDetailItems`（保留上次成功快照）、return（现有 finally 照常 `setDetailLoading(false)`）；成功分支先清 `detailLoadError` 再写 `detailItems`。
   - 渲染：新增 `detailLoadError` state；`detailLoading` 之后、列表之前，`detailLoadError && visibleDetailEmpty`（当前可见分类四类皆空）→ `EmptyState`「标签内容加载失败」（description=detailLoadError，outline 重试按钮）；有旧列表时旧列表照常显示，且筛选条下方加 `role="alert"` 行内提示「标签内容加载失败」+ `variant="outline" size="sm"` 重试（与列表页 countsFailed 同款，任务可选推荐项，已做）；原「该分类下暂无内容」空态加 `!detailLoadError` 前置条件。
   - 未动 `fetchTags` / `tag-counts.ts` / 增删改 / 筛选条视觉 / 共享组件 / shared 类型 / 其它页面。

页面层单测说明：page.tsx 是重客户端组件（supabase client + 大量 UI），仓库内同类页面（favorites 等）也只对抽出的纯函数做单测，页面分支逻辑无既有测试基建；本卡已把全部失败判定收敛进纯函数，页面仅剩「loadError 有值→错误 UI / 无值→正常列表」的直接映射，逐分支：a) 失败+无旧数据→错误 EmptyState；b) 失败+有旧数据→旧列表+行内提示（toast 另提示）；c) 成功→清 error 写新 items；d) 成功且真空态→原「该分类下暂无内容」。

## 步骤 4–5：测试与本地验证 ✅

- `corepack pnpm -C apps/web exec tsc --noEmit` → exit 0
- `corepack pnpm -C apps/web lint` → exit 0（No ESLint warnings or errors）
- `corepack pnpm -C apps/web exec vitest run` → exit 0，**1940 passed / 2 skipped**（基线 1934 passed / 2 skipped，+6 为本卡新增用例，无失败、无减少）
- 未跑 e2e（遵守任务要求，不占 3000 端口）。

## 下一步

步骤 6：提交 → push → `gh pr create` → 等 CI 五项全绿 → squash merge。

## 步骤 6：提交 / PR / CI / 合并 ✅（任务完成）

- 提交 `a2f44a3`（fix(tags): surface tag detail content load failures instead of empty state），只 add 了三个改动文件，docs/handoff/* 保持未跟踪。
- push 分支 `fix/tags-detail-load-honesty`，创建 **PR #384**（正文含问题/改法/测试）。
- CI 五项**全绿**，无需任何重跑：verify 3m14s / db-test 1m27s / e2e-test 7m53s / sw-e2e 4m15s / collab-e2e 9m50s。
- `gh pr merge 384 --squash --delete-branch` → master 新提交 **`06e9ce8`**；本地与远程特性分支均已删除；本地 master 已同步到 `06e9ce8`，工作区无已跟踪改动。

## 结论

任务全部完成，无剩余事项。#381–#384 之后，标签页（列表/计数/详情）的加载失败均如实呈现并保留旧快照。

