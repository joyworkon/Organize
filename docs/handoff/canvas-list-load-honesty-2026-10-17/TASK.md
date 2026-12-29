# 任务：构思画布列表加载失败被伪装成「还没有画布」（规划：五狗；执行：ZCode）

仓库 /Users/k/Documents/ZCode/Organize，基线 master `baf925e`（#385 已合并）。只做下面这件事，不要扩大范围。

## 背景
`docs/design/migration-plan.md` 测试矩阵「data & network」：失败可重试、不假装成功、状态配文字。#381–#385 已修完笔记列表 / 收藏夹 / 标签列表 / 标签详情 / 倒数日的同类问题。规划方核查发现**构思画布列表页** `apps/web/app/(main)/canvas/page.tsx` 仍不诚实：

1. `refresh`（约 37–40 行）：`const list = await listCanvases(); setItems(list ?? []);`。`listCanvases()`（`lib/canvas/repository.ts` 54 行）请求失败返回 `null`，于是失败被写成空数组。
2. 首屏失败 → `items` 变 `[]` → 渲染「还没有画布」+「新建构思画布」（约 123–131 行），把加载失败伪装成从没建过画布；没有任何错误提示和重试。
3. 重命名/复制/删除成功后会 `void refresh()`；这时 refresh 失败会把**已有列表清空**成「还没有画布」，丢掉上次成功快照。
4. 失败时没有 toast，也没有离线门控（离线由顶栏角标表达，参考 favorites/tags/countdown 页用 `isOnline()`，来自 `@/lib/offline/network`）。

参考写法：`apps/web/app/(main)/tasks/countdown/page.tsx`（#385：`loadError` + 错误 EmptyState + outline 重试 + 有旧列表时 `role="alert"` 行内提示 + `isOnline()` 门控 toast）、`apps/web/lib/tasks/countdown.ts` 的 `nextCountdownDaysAfterLoad` 纯函数。

## 目标
1. **纯函数（便于单测）**：新建 `apps/web/lib/canvas/list-load.ts`，导出例如
   `nextCanvasItemsAfterLoad({ previous, list }: { previous: CanvasListItem[] | null; list: CanvasListItem[] | null }): { items: CanvasListItem[] | null; loadError: string | null }`：
   - `list === null`（失败）→ `items: previous`（首屏为 null），`loadError: "画布列表加载失败"`；
   - 成功 → `items: list`，`loadError: null`。
   同目录新建 `list-load.test.ts`，至少覆盖：成功替换并清错；失败保留非空 previous；首屏失败 previous=null 时 items 仍为 null 且有 loadError；成功空数组 → `[]` 且 loadError null。
2. **页面改动**（`canvas/page.tsx`）：
   - 新增 `loadError: string | null` state；`refresh` 用纯函数计算结果（用 ref 或函数式 setState 读 previous，避免把 `items` 加进 `useCallback` deps 造成 useEffect 循环）；失败且 `isOnline()` 时弹 destructive toast「画布列表加载失败」，离线不弹。
   - 渲染：
     - `items === null && !loadError` → 现有「加载中…」；
     - `items === null && loadError` → 居中错误块：文字「画布列表加载失败」+ `<Button variant="outline" onClick={() => void retry()}>重试</Button>`（retry = 清 loadError 后 refresh，清掉后会短暂显示加载中，可以接受）。**不要**显示「还没有画布」。
     - `items.length === 0 && !loadError` → 维持现有空态「还没有画布」。
     - `items` 非空且 `loadError` → 继续显示列表，并在列表上方加一行 `role="alert"` 行内提示「画布列表加载失败」+ `variant="outline" size="sm"` 重试（与 countdown 页同款）。
3. **勿做**：不改 `listCanvases` 签名和 `lib/canvas/repository.ts`、`components/library/add-to-canvas-dialog.tsx`、mock shim、新建/重命名/复制/删除的逻辑与 toast、`canvas-list-empty` 空态样式、画布编辑器、其它页面、DB/API、`globals.css`。

## 执行步骤（按顺序，一步做完再做下一步）
1. `git checkout master && git pull origin master`（osxkeychain 挂起就用 `git -c 'credential.helper=!gh auth git-credential' pull origin master`），确认 HEAD 为 `baf925e` 或更新；`git checkout -b fix/canvas-list-load-honesty`。
2. 读 `apps/web/app/(main)/canvas/page.tsx` 全文、`lib/canvas/repository.ts` 的 `listCanvases`/`requestJson`，参考 countdown 页失败分支，逐条核对背景 1–4 是否属实，写进 PROGRESS.md。并 `rg -n "还没有画布|canvas-list-empty" apps/web/e2e` 确认现有 e2e 是否依赖空态（只要成功空列表行为不变就不会受影响）。若与描述不符（例如已被修过），停下写 PROGRESS.md + HANDOFF.md 退出，交给规划方。
3. 按「目标 1–2」做最小修改。
4. 测试（不新装依赖，vitest）：新用例全过；全量 `vitest run` 保持通过（基线 **1944 passed / 2 skipped**，只能多不能少，不能有失败）。
5. 本地验证并把命令与退出码写进 PROGRESS.md（仓库根目录跑）：
   - `corepack pnpm -C apps/web exec tsc --noEmit`
   - `corepack pnpm -C apps/web lint`
   - `corepack pnpm -C apps/web exec vitest run`（记录 passed/skipped）
   - **不要在本地跑 e2e**（会占用 3000 端口上的服务）。
6. 提交 → push → `gh pr create` → 等 CI 五项（verify / db-test / e2e-test / sw-e2e / collab-e2e）全绿 → `gh pr merge --squash --delete-branch`。不 force push、不直推 master。每步追加 PROGRESS.md。CI 失败先看日志判断是否与本改动有关；无关的已知 flake 可 `gh run rerun --failed` 一次。
7. 遇额度/限流/配额报错或额度剩约 3%：写 HANDOFF.md + PROMPT.md 后退出，不要硬撑。

## 完成定义
- PR 已 squash 合并进 master，本地 master 已 pull。
- 画布列表请求失败不再显示「还没有画布」，有错误提示 + 重试；已有列表在刷新失败时保留；离线不弹 destructive toast。
- 纯函数单测覆盖上述分支；tsc/lint/vitest 全绿；CI 五项全绿。
