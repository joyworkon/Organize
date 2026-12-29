# 任务：标签管理页加载失败被静默吞掉——标签查询失败显示「还没有标签」、计数查询失败把使用数显示成 0（规划：五狗；执行：ZCode）

仓库 /Users/k/Documents/ZCode/Organize，基线 master `d252fd4`（#382 已合并）。只做下面这件事，不要扩大范围。

## 背景
`docs/design/migration-plan.md` 测试矩阵「data & network」：失败可重试、不假装成功、状态配文字。#381（笔记列表）和 #382（收藏夹）刚修完同类问题，参考 `apps/web/app/(main)/favorites/page.tsx` + `favorites-load.ts` 的写法（`loadError` state、`EmptyState`「…加载失败」+「重试」、`isOnline()`（`@/lib/offline/network`）控制 destructive toast、部分失败时行内提示 + `variant="outline" size="sm"` 重试按钮）。

规划方核查发现**标签管理页** `apps/web/app/(main)/tags/page.tsx` 的 `fetchTags`（约 56–108 行）有两处问题：

1. `const { data: tagData } = await supabase.from("tags")...`（约 62 行）**不看 error**。失败时 `tagData` 为 null → `setTags([])`，页面显示「还没有标签 / 创建标签来整理你的内容」+「创建标签」按钮（约 531–540 行），把加载失败伪装成「从没建过标签」，还冲掉了已显示的旧列表。
2. 四个计数查询 `Promise.all([item_tags, note_tags, task_tags, lesson_tags])`（约 69–74 行）**都不看 error**。某个失败时对应计数全变 0 → 卡片显示 0 和「共 N 个内容」偏少（约 553–601 行），详情头部「共 N 个内容」（约 297 行）也偏少；**更危险的是删除确认框**（约 647–649 行）在使用数为 0 时不提示「该标签当前用在 N 个内容上」，用户可能以为标签没人用就删了。

## 目标
1. **标签查询失败**：解构 `{ data: tagData, error: tagError }`。失败时**不** `setTags`（保留旧列表）；新增 state `loadError`（字符串，用 error.message，没有就用「加载标签失败」）；在线时弹 destructive toast「加载标签失败」（`toast` 来自 `@/hooks/use-toast`），离线不弹；return（finally 里 `setLoading(false)` 照常）。成功时清 `loadError`。
   渲染：`loading` 之后、`filtered.length === 0` 空态之前插一个分支——`loadError && tags.length === 0` 时显示 `EmptyState`，`icon={TagIcon}`、`title="标签加载失败"`、`description={loadError}`、`action={<Button variant="outline" onClick={() => void fetchTags()}>重试</Button>}`。有旧列表时继续显示旧列表（toast 已提示）。
2. **计数查询失败**：把「由四个关联查询结果算出每个标签的计数」抽成同目录新文件 `apps/web/app/(main)/tags/tag-counts.ts` 的纯函数（名字自定，例如 `buildTagCounts(tagRows, userId, { reading, note, task, lesson })`，每类入参是 `{ data, error }`），返回 `{ tags: TagWithCount[], countsFailed: boolean }`：任一类 error 非空 → `countsFailed: true`（标签本身照常返回）。页面新增 state `countsFailed`，据此：
   - 标签卡片：`countsFailed` 时四个图标后的数字显示「–」，底部「共 N 个内容」改成「使用数加载失败」；
   - 标签列表上方显示一行行内提示「标签使用数加载失败」+「重试」按钮（`variant="outline" size="sm"`，点了调 `fetchTags()`，加 `role="alert"`），`countsFailed` 为 false 时不显示；
   - 在线时额外弹一次 destructive toast「标签使用数加载失败」，离线不弹；
   - 详情头部（约 297–301 行）：`countsFailed` 时「共 N 个内容 · …」整段改为「使用数加载失败」；
   - **删除确认框**：`countsFailed` 时不显示具体数字，改为提示「暂时无法确认该标签用在多少内容上，删除后会自动从这些内容上移除。」（后接原有「此操作不可撤销。」）；`countsFailed` 为 false 时维持现有文案与逻辑。
   - 成功时 `countsFailed` 清为 false。
3. 计数逻辑本身（每类 +1 累加、缺省全 0、color 缺省 "blue"）保持不变，只是搬进纯函数。

## 执行步骤（按顺序，一步做完再做下一步）
1. `git checkout master && git pull origin master`（osxkeychain 挂起就用 `git -c 'credential.helper=!gh auth git-credential' pull origin master`），确认 HEAD 为 `d252fd4` 或更新；`git checkout -b fix/tags-list-load-honesty`。
2. 读 `apps/web/app/(main)/tags/page.tsx`，并参考 `apps/web/app/(main)/favorites/page.tsx`、`favorites-load.ts` 的写法，逐条核对上面背景 1–2 是否属实，写进 PROGRESS.md。若与描述不符（例如已被修过），停下写 PROGRESS.md + HANDOFF.md 退出，交给规划方。
3. 按「目标 1–3」做最小修改：只改 `apps/web/app/(main)/tags/page.tsx`，新增 `apps/web/app/(main)/tags/tag-counts.ts` 和 `tag-counts.test.ts`。
   **勿做**：不改 `fetchTagDetail`（标签详情页的条目加载，另立任务）、创建/编辑/删除标签的写入逻辑（`handleCreate`/`handleEdit`/`handleDelete`）、`EmptyState`/`Button`/`TagBadge` 等共享组件、`@organize/shared` 类型、页内搜索、`getUser()` 为空时的早退逻辑、其它页面、DB schema/RLS/RPC、`globals.css`、视觉布局。
4. 测试（不新装依赖，vitest）：在 `tag-counts.test.ts` 至少覆盖——四类都成功时计数正确（含同一标签多条关联累加、无关联标签为全 0、color 缺省为 blue）；某一类 error 时 `countsFailed: true` 且标签仍返回；全部成功时 `countsFailed: false`；`tagRows` 为空时返回空数组。页面层若不易单测，在 PROGRESS.md 写明原因并逐分支说明逻辑。已有测试全部保持通过。
5. 本地验证并把命令与退出码写进 PROGRESS.md（仓库根目录跑）：
   - `corepack pnpm -C apps/web exec tsc --noEmit`
   - `corepack pnpm -C apps/web lint`
   - `corepack pnpm -C apps/web exec vitest run`（记录 passed/skipped；基线 1930 passed / 2 skipped，只能多不能少，不能有失败）
   - **不要在本地跑 e2e**（会占用 3000 端口上的服务）。
6. 提交（如 `fix(tags): surface tag list and usage-count load failures instead of empty/zero states`），只 add 本次改动的代码/测试文件（`docs/handoff/*` 保持未跟踪）；push 分支（osxkeychain 挂起就用一次性 `git -c 'credential.helper=!gh auth git-credential' push -u origin <分支>`，不改全局配置），`gh pr create`，正文写清问题、改法、测试。
   等 CI 五项（verify/db-test/e2e-test/sw-e2e/collab-e2e）全绿后 `gh pr merge --squash --delete-branch`，再 `git checkout master && git pull` 同步。
   - CI 失败先看真实日志修；与改动无关的已知失败（collab-e2e synced-block 双浏览器 flake、Docker Hub 限流）可只重跑该 job 一次，并在 PROGRESS.md 写明判定依据；仍失败就停下写 HANDOFF.md 交给规划方。

## 禁止
不 force push、不直推 master、不改 3000/3200 端口上的服务、不动 .env、不写密钥、不改 DB schema/RLS/RPC SQL、不改其它无关文件、不做画布、不做跨 tab 并发新建。

## 额度与交接（必须遵守）
- 每完成一个步骤，就把进度追加写到 `docs/handoff/tags-list-load-honesty-2026-10-17/PROGRESS.md`（做了什么、当前分支/提交、下一步）。
- 若你能查到自己的额度，剩余 ≤5% 时开始准备交接，≤3% 时立即停新工作。
- 一旦遇到额度/限流/配额类报错，立刻停止编码，写同目录 `HANDOFF.md`（目标、分支、HEAD、已完成、未完成、验证结果、下一步）和可直接粘贴的 `PROMPT.md`，然后退出。（BigModel 504 Gateway Timeout 是可重试的网络错误，不算额度问题。）

## 结束汇报（中文）
做了什么、分支/提交/PR 链接、各验证命令结果、CI 结果、是否合并、剩余事项。
