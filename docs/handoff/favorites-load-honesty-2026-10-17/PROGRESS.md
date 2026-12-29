# PROGRESS：favorites-load-honesty-2026-10-17（执行：ZCode）

## 2026-10-17

### 步骤 1：同步 master、建分支 ✅
- `git checkout master && git pull origin master` → Already up to date，HEAD = `15f3acf`（与 TASK.md 基线一致）。
- 建分支 `fix/favorites-load-honesty`。

### 步骤 2：核对背景 1–3 ✅ 全部属实
对照 `apps/web/app/(main)/favorites/page.tsx`（HEAD 15f3acf）逐行核实：
1. 第 39 行 `const { data: favs } = await supabase.from("favorites")...` 确实不看 error；失败时 favs=null → 第 45 行 `favList = []` → 第 77 行 `setFavorites([])` 冲掉旧列表，且后续条目查询因 id 列表为空全部走 `Promise.resolve({ data: [] })`，最终渲染第 183–188 行「还没有收藏内容」空态。✅
2. 第 51–60 行三个条目查询 `Promise.all` 均不看 error；第 63–65 行 `readingsRes.data || []` 在失败时得到空 Map → 第 67–75 行 `fav.item = undefined`。✅
3. 第 215–219 行渲染：`isReading && (reading?.title || reading?.url || "已删除的文章")` 与 `!fav.item && "内容已删除"` 在缺 item 时同时成立，标题渲染出两段文字「已删除的文章内容已删除」（task 同理）。✅
参考 `notes/page.tsx` 的写法已确认：`loadError` state（99 行）、`loadError && notes.length === 0` 分支 EmptyState + 重试按钮（1049–1055 行）、失败时 `isOnline()` 才弹 toast（178–180、269–274 行）、分组失败行内提示 + 重试（1006–1019 行）。
shared 类型确认：`Favorite`/`FavoriteTargetType`（index.ts 429–438）、`ReadingItem`（5–23）、`Note`（48+）、`Task`（211+）。

### 步骤 3：最小修改 ✅
- 新增 `apps/web/app/(main)/favorites/favorites-load.ts`：`FavoriteWithItem`（含 `itemLoadFailed?: boolean`）、`ItemLoadResult<T>`（error 可选，兼容空 id 列表的 `Promise.resolve({ data: [] })`）、纯函数 `attachFavoriteItems(favList, { reading, note, task })` → `{ favorites, failedTypes }`。某类 error 非空 → 该类全部收藏 `itemLoadFailed: true`、不挂 item；查询成功但缺某条（真删除）→ 不挂 item、不标记失败。
- 修改 `apps/web/app/(main)/favorites/page.tsx`：
  - 收藏查询解构 `favsError`：失败时 `setLoadError(favsError.message || "加载收藏夹失败")`、**不** `setFavorites`（保留旧列表）、在线 `isOnline()` 弹 destructive toast「加载收藏夹失败」、return；成功路径 `setLoadError(null)`。
  - 条目查询改走 `attachFavoriteItems`；`setItemLoadFailedTypes(plan.failedTypes)`；failedTypes 非空且在线弹一次 destructive toast「部分收藏内容加载失败」。
  - 渲染：loading 后、空态前插入 `loadError && favorites.length === 0` → `EmptyState`（title「收藏夹加载失败」/description=loadError/outline 重试按钮，与笔记页同款）；tab 条下方新增 failedTypes 非空时的行内提示「部分收藏内容加载失败」+ `variant="outline" size="sm"` 重试按钮（role="alert"）。
  - 修标题双文字 bug：缺 item 时只显示一段——`itemLoadFailed` →「内容加载失败」，否则「内容已删除」；有 item 时维持 `reading.title || reading.url`、`note.title || "无标题笔记"`、`task.title`。
  - 新增 import：`isOnline`（@/lib/offline/network）、`attachFavoriteItems`/`FavoriteWithItem`（./favorites-load）；删掉页面内本地 `FavoriteWithItem` 定义与不再使用的 `Favorite` 导入。
- 未触碰勿做清单中的任何文件/逻辑。

### 步骤 4：测试 ✅
- 新增 `favorites-load.test.ts` 四个用例：三类全成功正确挂载；reading error 时该类标记加载失败、其它类正常；成功但缺某条（真删除）不标记失败；空 id 列表（无 error 字段）正常。全部通过（定向跑 4 passed）。

### 步骤 5：本地验证 ✅（仓库根目录）
- `corepack pnpm -C apps/web exec tsc --noEmit` → exit 0
- `corepack pnpm -C apps/web lint` → exit 0（No ESLint warnings or errors）
- `corepack pnpm -C apps/web exec vitest run` → 全部通过：**1930 passed | 2 skipped**（基线 1926 passed / 2 skipped，+4 为新增用例；无失败。`notifications-click.test.ts` 输出的 "Not implemented: window.focus" 为 jsdom 噪音，该文件本身 passed）
- 未在本地跑 e2e（遵守 TASK 要求）。

### 页面层未单测的分支说明
`page.tsx` 为 `"use client"` 页面组件，现有仓库没有对页面组件做渲染级单测的先例（无 testing-library 依赖，不新装依赖的前提下无法渲染断言）；失败分支的逻辑收敛在纯函数 `attachFavoriteItems`（已测）+ 与 `notes/page.tsx` 相同的既有模式（loadError/EmptyState/isOnline toast），逐分支：
- 收藏查询失败 → `setLoadError` + return（不 setFavorites）→ 渲染 `loadError && favorites.length === 0` 分支显示 EmptyState+重试；有旧列表时只弹 toast。
- 条目部分失败 → favorites 照常 set（收藏本身成功），failedTypes 驱动行内提示 + 条目标题「内容加载失败」。
- 全部成功 → loadError=null、failedTypes 空 → 与现有行为一致。

### 步骤 6（完成）：提交 / PR / CI / 合并 ✅
- 提交 `6753212` `fix(favorites): surface favorites and item load failures instead of empty/deleted states`（只 add 了 page.tsx + favorites-load.ts + favorites-load.test.ts 三个文件；`docs/handoff/*` 保持未跟踪）。
- 已 push `fix/favorites-load-honesty` → `gh pr create` → **PR #382**（https://github.com/joyworkon/Organize/pull/382）。
- **CI 五项全绿**（无重跑、无已知失败豁免）：verify 3m16s ✅ / db-test 2m39s ✅ / e2e-test 8m34s ✅ / sw-e2e 4m16s ✅ / collab-e2e 9m56s ✅。
- `gh pr merge 382 --squash --delete-branch` → master 新提交 `d252fd4`；本地已切回 master 并 pull 同步；远程与本地特性分支均已删除（`git fetch --prune` 清掉残留 tracking 引用）。

## 任务完成
全部 6 步执行完毕，无剩余事项。未 force push、未直推 master、未触碰勿做清单；未遇额度/限流报错，无需 HANDOFF。
