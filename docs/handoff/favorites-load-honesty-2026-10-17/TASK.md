# 任务：收藏夹页加载失败被静默吞掉——收藏查询失败显示「还没有收藏内容」、条目查询失败把收藏显示成「内容已删除」（规划：五狗；执行：ZCode）

仓库 /Users/k/Documents/ZCode/Organize，基线 master `15f3acf`（#381 已合并）。只做下面这件事，不要扩大范围。

## 背景
`docs/design/migration-plan.md` 测试矩阵「data & network」：失败可重试、不假装成功、状态配文字。#381 刚修完笔记列表页同类问题（参考 `apps/web/app/(main)/notes/page.tsx` 的 `loadError` + `EmptyState`「笔记列表加载失败」+「重试」按钮，以及 `isOnline()` 控制 toast）。规划方核查发现**收藏夹页** `apps/web/app/(main)/favorites/page.tsx` 的 `fetchFavorites`（约 33–80 行）有三处问题：

1. `const { data: favs } = await supabase.from("favorites")...`（约 39 行）**不看 error**。查询失败时 `favs` 为 null → `favList = []` → `setFavorites([])`，页面显示「还没有收藏内容 / 点击文章、笔记或任务上的星标图标即可收藏」，把加载失败伪装成「从没收藏过」，还冲掉了已显示的旧列表。
2. 三个条目查询 `Promise.all([reading_items, notes, tasks])`（约 51–60 行）**都不看 error**。某类查询失败时该类 Map 为空 → 这些收藏的 `fav.item` 为 undefined → 渲染成「已删除的文章 / 已删除的任务 / 内容已删除」，把加载失败伪装成「内容被删了」，用户可能因此去取消收藏。
3. 渲染小 bug（约 218–222 行）：文章/任务条目缺 `item` 时，标题里会同时出现「已删除的文章」和「内容已删除」两段文字（`isReading && (... || "已删除的文章")` 与 `!fav.item && "内容已删除"` 同时成立）。

## 目标
1. **收藏查询失败**：解构 `{ data: favs, error: favsError }`。失败时**不** `setFavorites`（保留旧列表）；新增 state `loadError`（字符串，文案用 error.message，没有就用「加载收藏夹失败」）；在线时（`isOnline()`，来自 `@/lib/offline/network`）弹 destructive toast「加载收藏夹失败」，离线不弹；`setLoading(false)` 照常（现有 finally 已做）。成功时清 `loadError`。
   渲染：`loading` 之后、空态之前插一个分支——`loadError && favorites.length === 0` 时显示 `EmptyState`，`title="收藏夹加载失败"`、`description={loadError}`、`action={<Button variant="outline" onClick={() => void fetchFavorites()}>重试</Button>}`（与笔记列表页同款）。有旧列表时继续显示旧列表（toast 已提示）。
2. **条目查询失败**：把「按类型把查询结果挂到收藏上」抽成同目录新文件 `apps/web/app/(main)/favorites/favorites-load.ts` 的纯函数（名字自定，例如 `attachFavoriteItems(favList, { reading, note, task })`，每类入参是 `{ data, error }`），返回 `{ favorites, failedTypes }`：某类 error 非空时该类收藏标记为「加载失败」（例如给条目加 `itemLoadFailed: true`，或返回 failedTypes 集合供渲染判断——做法自选），**不能**当成已删除。页面据此：
   - 该类收藏的标题显示「内容加载失败」（不显示「已删除…」）；
   - 列表上方显示一行内联提示「部分收藏内容加载失败」+「重试」按钮（`variant="outline" size="sm"`，点了调 `fetchFavorites()`），failedTypes 为空时不显示；
   - 在线时额外弹一次 destructive toast「部分收藏内容加载失败」，离线不弹。
   - 查询成功但确实查不到的条目（真被删了）维持显示「内容已删除」。
3. **修渲染 bug**：缺 `item` 时标题只显示一段文字——加载失败的类型显示「内容加载失败」，否则显示「内容已删除」；有 `item` 时维持现有文案（`reading.title || reading.url`、`note.title || "无标题笔记"`、`task.title`）。

## 执行步骤（按顺序，一步做完再做下一步）
1. `git checkout master && git pull origin master`（osxkeychain 挂起就用 `git -c 'credential.helper=!gh auth git-credential' pull origin master`），确认 HEAD 为 `15f3acf` 或更新；`git checkout -b fix/favorites-load-honesty`。
2. 读 `apps/web/app/(main)/favorites/page.tsx`，并参考 `apps/web/app/(main)/notes/page.tsx` 的 loadError/EmptyState/重试/`isOnline()` 写法，逐条核对上面背景 1–3 是否属实，写进 PROGRESS.md。若与描述不符（例如已被修过），停下写 PROGRESS.md + HANDOFF.md 退出，交给规划方。
3. 按「目标 1–3」做最小修改：只改 `apps/web/app/(main)/favorites/page.tsx`，新增 `apps/web/app/(main)/favorites/favorites-load.ts` 和 `favorites-load.test.ts`。
   **勿做**：不改 `EmptyState`、`Button` 等共享组件、`favorite-button.tsx`、取消收藏逻辑 `handleUnfavorite`、标签页切换/计数/页内搜索逻辑、`getUser()` 为空时的早退逻辑、其它页面、DB schema/RLS/RPC、`globals.css`、视觉布局。
4. 测试（不新装依赖，vitest）：在 `favorites-load.test.ts` 至少覆盖——三类都成功时正确挂上 item；某类 error 时该类标记为加载失败、其它类正常；某类成功但缺某条（真删除）时不标记失败；空 id 列表（`Promise.resolve({ data: [] })` 的情形）正常。页面层若不易单测，在 PROGRESS.md 写明原因并逐分支说明逻辑。已有测试全部保持通过。
5. 本地验证并把命令与退出码写进 PROGRESS.md（仓库根目录跑）：
   - `corepack pnpm -C apps/web exec tsc --noEmit`
   - `corepack pnpm -C apps/web lint`
   - `corepack pnpm -C apps/web exec vitest run`（记录 passed/skipped；基线 1926 passed / 2 skipped，只能多不能少，不能有失败）
   - **不要在本地跑 e2e**（会占用 3000 端口上的服务）。
6. 提交（如 `fix(favorites): surface favorites and item load failures instead of empty/deleted states`），只 add 本次改动的代码/测试文件（`docs/handoff/*` 保持未跟踪）；push 分支（osxkeychain 挂起就用一次性 `git -c 'credential.helper=!gh auth git-credential' push -u origin <分支>`，不改全局配置），`gh pr create`，正文写清问题、改法、测试。
   等 CI 五项（verify/db-test/e2e-test/sw-e2e/collab-e2e）全绿后 `gh pr merge --squash --delete-branch`，再 `git checkout master && git pull` 同步。
   - CI 失败先看真实日志修；与改动无关的已知失败（collab-e2e synced-block 双浏览器 flake、Docker Hub 限流）可只重跑该 job 一次，并在 PROGRESS.md 写明判定依据；仍失败就停下写 HANDOFF.md 交给规划方。

## 禁止
不 force push、不直推 master、不改 3000/3200 端口上的服务、不动 .env、不写密钥、不改 DB schema/RLS/RPC SQL、不改其它无关文件、不做画布、不做跨 tab 并发新建。

## 额度与交接（必须遵守）
- 每完成一个步骤，就把进度追加写到 `docs/handoff/favorites-load-honesty-2026-10-17/PROGRESS.md`（做了什么、当前分支/提交、下一步）。
- 若你能查到自己的额度，剩余 ≤5% 时开始准备交接，≤3% 时立即停新工作。
- 一旦遇到额度/限流/配额类报错，立刻停止编码，写同目录 `HANDOFF.md`（目标、分支、HEAD、已完成、未完成、验证结果、下一步）和可直接粘贴的 `PROMPT.md`，然后退出。（BigModel 504 Gateway Timeout 是可重试的网络错误，不算额度问题。）

## 结束汇报（中文）
做了什么、分支/提交/PR 链接、各验证命令结果、CI 结果、是否合并、剩余事项。
