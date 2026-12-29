# PROGRESS — tags-list-load-honesty

## 步骤 1：同步 master、建分支（2026-10-17）

- `git checkout master && git pull origin master` → Already up to date，HEAD = `d252fd4`（与任务基线一致）。
- `git checkout -b fix/tags-list-load-honesty`，分支已建。
- 工作区仅未跟踪的 `docs/handoff/*`，保持不动。

## 步骤 2：核对背景 1–2（2026-10-17）

读了 `apps/web/app/(main)/tags/page.tsx`（663 行）与参考实现
`apps/web/app/(main)/favorites/page.tsx` + `favorites-load.ts`（+ `favorites-load.test.ts` 测试风格）。逐条核对：

1. **属实**。`page.tsx:62` `const { data: tagData } = await supabase.from("tags")...` 不解构 error；
   失败时 `tagData` 为 null → 第 97 行 `(tagData || []).map(...)` 得 `[]` → `setTags([])`，
   第 532–540 行空态显示「还没有标签 / 创建标签来整理你的内容」+「创建标签」按钮，
   把加载失败伪装成「从没建过标签」且冲掉已显示的旧列表。
2. **属实**。`page.tsx:68-73` 四个计数查询 `Promise.all` 结果只取 `.data`（76–95 行 `|| []` 兜底），
   都不看 error。某类失败时该类计数全为 0：
   - 卡片四个图标后的数字显示 0（553–569 行），底部「共 N 个内容」偏少（599–601 行）；
   - 详情头部「共 N 个内容 · …」偏少（296–302 行）；
   - 删除确认框 647–649 行 `totalUsage(deleteTarget) > 0` 判断在计数全 0 时为假，
     漏提示「该标签当前用在 N 个内容上」，用户可能误以为标签没人用就删了。

参考写法确认：favorites 用 `loadError` state + 在线 `isOnline()` 才弹 destructive toast +
`EmptyState`「…加载失败」+ outline 重试按钮 + `role="alert"` 行内提示（`variant="outline" size="sm"`）。
`EmptyState` props（icon/title/description/action）与 `TagWithCount`（note_count / reading_item_count /
task_count / lesson_count 可选）均已核对。

结论：与任务描述一致，未被修过，继续步骤 3。

下一步：按目标 1–3 改 `page.tsx`、新增 `tag-counts.ts` + `tag-counts.test.ts`。

## 步骤 3：最小修改（2026-10-17）

改动三个文件，未动禁改范围（fetchTagDetail / handleCreate / handleEdit / handleDelete /
共享组件 / shared 类型 / 搜索 / getUser 早退 / 其它页面 / DB / globals.css / 布局）：

1. **新增 `apps/web/app/(main)/tags/tag-counts.ts`**：`buildTagCounts(tagRows, userId, { reading, note, task, lesson })`
   纯函数，返回 `{ tags: TagWithCount[], countsFailed: boolean }`。计数逻辑原样搬入
   （每类 +1 累加、缺省全 0、color 缺省 "blue"）；任一类 error 非空 → countsFailed=true，标签照常返回。
2. **新增 `apps/web/app/(main)/tags/tag-counts.test.ts`**：4 条用例（详见步骤 4）。
3. **改 `apps/web/app/(main)/tags/page.tsx`**：
   - imports 增加 `toast`（@/hooks/use-toast）、`isOnline`（@/lib/offline/network）、`buildTagCounts`；
   - 新增 state `loadError: string | null`、`countsFailed: boolean`；
   - `fetchTags`：标签查询解构 `error: tagError`，失败时不 setTags、`setLoadError(message || "加载标签失败")`、
     在线弹 destructive toast「加载标签失败」、return（finally 照常 setLoading(false)）；
     成功路径走 `buildTagCounts`，`setTags(plan.tags)`、`setLoadError(null)`、
     `setCountsFailed(plan.countsFailed)`，countsFailed 且在线时弹一次「标签使用数加载失败」；
   - 渲染：`loading` 之后、空态之前插 `loadError && tags.length === 0` 分支
     （EmptyState：icon=TagIcon / title="标签加载失败" / description=loadError / outline 重试按钮）；
   - 标签列表上方 `countsFailed` 时显示 `role="alert"` 行内提示「标签使用数加载失败」+
     `variant="outline" size="sm"` 重试按钮（调 fetchTags）；
   - 卡片四个图标后数字 `countsFailed ? "–" : 原数字`，底部「共 N 个内容」→「使用数加载失败」；
   - 详情头部：`countsFailed` 时整段「共 N 个内容 · …」改为「使用数加载失败」；
   - 删除确认框：`countsFailed` 时不显示数字，改「暂时无法确认该标签用在多少内容上，
     删除后会自动从这些内容上移除。」+ 原有「此操作不可撤销。」；false 时维持原文案。

## 步骤 4：测试覆盖（2026-10-17）

`tag-counts.test.ts` 四条用例：
1. 四类都成功：同标签多关联累加（reading 2 条同 tag）、无关联标签全 0、color 缺省 blue、显式 color 保留；
2. 某类 error：countsFailed=true 且标签仍返回（失败类计数按 0 兜底）；
3. 四类都成功（含无 error 字段的 `{ data: [] }` 与 `data: null, error: null`）：countsFailed=false；
4. tagRows 为空：返回空数组（顺带断言计数失败状态仍如实返回）。

页面层未单测的原因：`page.tsx` 是重客户端组件（supabase client、toast、Dialog、选中态详情视图），
仓库无针对它的页面级渲染测试基建（favorites #382 同样只测了纯函数 favorites-load.ts）；
本次页面改动是薄分支（loadError 空态 / countsFailed 三处文案替换 + 行内提示），
各分支逻辑：loadError 且无旧列表→EmptyState+重试；有旧列表→照常渲染旧列表（toast 已提示）；
countsFailed→卡片数字换 –、底部与详情头换文案、删除确认换「无法确认」提示、行内提示常驻可重试；
成功→两 state 清空恢复原渲染。

## 步骤 5：本地验证（2026-10-17，仓库根目录）

| 命令 | 退出码 | 结果 |
|---|---|---|
| `corepack pnpm -C apps/web exec tsc --noEmit` | 0 | 通过（首跑报 test helper color 类型 string≠TagColor，改为 `TagColor | null` 后通过） |
| `corepack pnpm -C apps/web lint` | 0 | No ESLint warnings or errors |
| `corepack pnpm -C apps/web exec vitest run` | 0 | Test Files 253 passed / 1 skipped；**Tests 1934 passed / 2 skipped**（基线 1930 + 新增 4，无失败；末尾 `window.focus` 为既有 notifications-click 测试的 jsdom 噪音，非失败） |

未跑 e2e（遵守任务要求，不占 3000 端口）。

下一步：步骤 6 提交 + push + PR + 等 CI。

## 步骤 6：提交 + PR（2026-10-17）

- 提交 `8e4366c` `fix(tags): surface tag list and usage-count load failures instead of empty/zero states`（只含 page.tsx + tag-counts.ts + tag-counts.test.ts，docs/handoff/* 未跟踪未提交）。
- 已 push `fix/tags-list-load-honesty` → https://github.com/joyworkon/Organize/pull/383
- 等 CI 五项（verify / db-test / e2e-test / sw-e2e / collab-e2e）全绿后 squash 合并。

## 步骤 6 完成：CI 全绿、已合并（2026-10-17）

- PR https://github.com/joyworkon/Organize/pull/383 五项 CI 全部通过，无需重跑：
  verify 2m36s / db-test 1m32s / e2e-test 7m59s / sw-e2e 3m22s / collab-e2e 11m37s。
- `gh pr merge 383 --squash --delete-branch` 完成，master 新提交 `56d5687`
  `fix(tags): surface tag list and usage-count load failures instead of empty/zero states (#383)`。
- 本地已切回 master 并同步（HEAD = 56d5687），工作区干净（仅未跟踪 docs/handoff/*），
  本地特性分支已删，远程分支已删（已 fetch --prune）。

## 任务完成总结

目标 1–3 全部达成，无扩大范围，无禁改项触碰。剩余事项：无
（fetchTagDetail 的详情条目加载失败提示按任务属另立任务，不在本卡范围）。
