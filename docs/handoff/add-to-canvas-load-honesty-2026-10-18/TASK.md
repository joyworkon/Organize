# 任务：资料库「添加到画布」对话框加载失败被伪装成「只有新建画布」（规划：五狗；执行：ZCode）

仓库 /Users/k/Documents/ZCode/Organize，基线 master `e837a3a`（#393 已合并）。只做下面这件事，不要扩大范围。

## 背景
`docs/design/migration-plan.md` 测试矩阵「data & network」：失败可重试、不假装成功、状态配文字。#381–#393 已修完笔记列表 / 收藏夹 / 标签 / 倒数日 / 构思画布列表页 / 资料库稍后读 / 复盘 / 任务模板·附件·提醒·层级 / 加入集合对话框等同类问题。画布**列表页** `app/(main)/canvas/page.tsx` 已用 `lib/canvas/list-load.ts` 的 `nextCanvasItemsAfterLoad` 诚实处理；**资料库「添加到画布」对话框**仍不诚实。规划方核查属实：

1. `apps/web/components/library/add-to-canvas-dialog.tsx` 打开时（约 66–78 行）：`const list = await listCanvases(); setCanvases(list ?? []);`——`listCanvases()` 失败返回 `null`（见 `lib/canvas/repository.ts`），`?? []` 把失败写成空数组。
2. 失败后 UI 仍渲染选择表单，下拉只有固定项「新建画布」（约 233 行），**无 loadError、无 toast、无重试**，用户会以为自己还没有任何画布，可能重复新建。
3. 全文件无 `loadError` state、无 `isOnline` 门控。真正空库（成功 0 条）时只显示「新建画布」是正确行为，应保持。
4. 选中已有画布后 `getCanvas` 失败会静默 `setBoards([])`（约 95–98 行）——**本任务不做**，留给后续；本任务只修画布列表这一跳。

应对齐 #386（canvas page）+ #393（add-to-collection）：**复用**已有 `lib/canvas/list-load.ts`（不要新建平行纯函数），对话框接线 loadError / 保留快照 / 错误提示 + 重试。

## 目标
1. **复用纯函数**：`import { CANVAS_LIST_LOAD_ERROR_MESSAGE, nextCanvasItemsAfterLoad } from "@/lib/canvas/list-load"`。对话框用 `previous: CanvasListItem[]`（可用 `canvasesRef`；首屏 previous=`[]`）。调用：`nextCanvasItemsAfterLoad({ previous: canvasesRef.current, list })`；失败时 `plan.items` 可能是 `[]`（首屏）或上次非空快照——按返回接线即可。**不要改** `list-load.ts` / `list-load.test.ts` / `repository.ts` / `canvas/page.tsx`（除非发现类型必须微调且有单测覆盖；默认零改动）。
2. **组件改动**（仅 `add-to-canvas-dialog.tsx`）：
   - 新增 `loadError: string | null`；`canvasesRef` 保留上次成功快照。打开时开始加载可 `setLoadError(null)`；失败保留 previous，不要 `list ?? []`。
   - 成功：`setCanvases(plan.items ?? [])`、清 loadError，并同步 ref。
   - 在线失败可 destructive toast（文案用 `CANVAS_LIST_LOAD_ERROR_MESSAGE`），`isOnline()` 来自 `@/lib/offline/network`；离线不弹 toast。
   - 渲染：
     - `loading` → 维持「加载画布列表…」；
     - `loadError && canvases.length === 0` → `role="alert"` 错误提示（**不要**假装只有「新建画布」可选）+ outline/sm 重试（重新 `listCanvases`）；
     - `canvases.length > 0 && loadError` → 仍显示下拉（含旧列表）+ 行内 `role="alert"` + 重试；
     - 无错 → 维持现有表单（含真正空库只有「新建画布」）。
   - 重试：清 loadError 后重新拉取；可用 `reloadCount` 或抽出 `loadCanvases` 函数。
3. **勿做**：不改 `listCanvases` / repository、不改 canvas 列表页、不改 `getCanvas`/boards/regions 失败路径、不改提交/新建画布/追加卡片业务、不改 `AddToCanvasButton`、不改 `globals.css`、不借机重构对话框布局。真的空库（成功 0 个画布）行为保持不变。

## 执行步骤（按顺序，一步做完再做下一步）
1. `git checkout master && git pull origin master`（osxkeychain 挂起就用 `git -c 'credential.helper=!gh auth git-credential' pull origin master`），确认 HEAD 为 `e837a3a` 或更新；`git checkout -b fix/add-to-canvas-load-honesty`。**提交时只 add 本任务相关业务文件与本 handoff 的 PROGRESS.md**；不要把其它未跟踪的 `docs/handoff/*` 塞进业务 PR。
2. 核对背景 1–4 是否属实，读 `lib/canvas/list-load.ts` 与 `canvas/page.tsx` 接线作参考；结果写入 PROGRESS.md。若已修好则在 PROGRESS 说明并停止。
3. 按目标改 `add-to-canvas-dialog.tsx`（复用纯函数，不新建 list-load）。
4. 若对话框行为值得单测：可在同目录或既有测试旁加轻量测试；**不要**为了凑数改 `list-load.test.ts` 的既有用例。无合适挂点可不加组件测，依赖手动推理 + 全量 vitest 回归。
5. 本地验证（仓库根目录）：
   - `corepack pnpm -C apps/web exec tsc --noEmit`
   - `corepack pnpm -C apps/web lint`
   - `corepack pnpm -C apps/web exec vitest run`
   记录退出码与 vitest 通过数（基线 **1996 passed / 2 skipped**）。不在本地跑 e2e。
6. 提交 → push → `gh pr create` → 等 CI 五项（verify / db-test / e2e-test / sw-e2e / collab-e2e）全绿 → `gh pr merge --squash --delete-branch` → 本地切回 master 并 pull。不 force push、不直推 master。每步更新 PROGRESS.md。

## 完成定义
- PR 已 squash 合并进 master，本地 master 已同步。
- 对话框在 `listCanvases` 失败时不再静默只剩「新建画布」；有错误提示 + 重试；成功空库行为不变。
- 复用 `lib/canvas/list-load.ts`，未改 repository / canvas page（默认）。
- tsc / lint / vitest 全绿；CI 五项全绿。

## 额度/限流
若额度剩约 3% 或遇限流/配额报错：写 HANDOFF.md + PROMPT.md（含已完成步骤、未完成步骤、确切文件与命令）后退出，不要硬撑。
