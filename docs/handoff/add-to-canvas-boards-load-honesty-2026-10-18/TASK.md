# 任务：资料库「添加到画布」对话框选中画布后 getCanvas 失败被伪装成「没有页面」（规划：五狗；执行：ZCode）

仓库 /Users/k/Documents/ZCode/Organize，基线 master `3c852f9`（#394 已合并）。只做下面这件事，不要扩大范围。

## 背景
`docs/design/migration-plan.md` 测试矩阵「data & network」：失败可重试、不假装成功、状态配文字。#381–#394 已修完笔记列表 / 收藏夹 / 标签 / 倒数日 / 构思画布列表页 / 资料库稍后读 / 复盘 / 任务模板·附件·提醒·层级 / 加入集合 / **添加到画布对话框的 listCanvases** 等同类问题。

#394 明确遗留：选中已有画布后 `getCanvas` 失败会静默 `setBoards([])`——把加载失败伪装成「该画布没有页面」。规划方核查属实（基线 `3c852f9`）：

1. `apps/web/components/library/add-to-canvas-dialog.tsx` 选中现有画布后的 effect（约 108–137 行）：`const res = await getCanvas(canvasId);`，`res.ok` 时映射 `content.boards`，**else 分支** `setBoards([]); setBoardId("");`——无 `boardsLoadError`、无 toast、无重试。
2. UI「页面」下拉（约 288–304 行）仅 `boards.map(...)`；失败后下拉为空，用户会以为该画布没有页面，且 `canSubmit` 因 `boardId === ""` 被禁用，无法区分「真的 0 页」与「加载失败」。
3. 真正空 boards（成功且 `content.boards.length === 0`）极少见但应保持诚实空态；失败必须另有错误提示 + 重试。
4. 同文件 listCanvases 路径已用 `lib/canvas/list-load.ts` + `loadError` 修好（#394）——**不要再动**。regions 那一跳在 `!res.ok` 时已 early return（不清空），本任务**不改** regions effect / 区块下拉；boardId 被清掉时 regions 被 guard 清空属连带，无需扩 scope。

应对齐 #390–#394：新增小纯函数 + 单测，对话框薄接线 `boardsLoadError` / 保留快照 / 错误提示 + 重试。

## 目标
1. **新增纯函数**（建议路径）：`apps/web/lib/canvas/boards-load.ts` + `boards-load.test.ts`。
   - 导出常量如 `CANVAS_BOARDS_LOAD_ERROR_MESSAGE = "画布页面加载失败"`（文案可微调，保持中文、简短）。
   - 导出 `nextBoardsAfterLoad`（命名可微调，保持同构）：入参至少含 `previous: T[]`、以及表示 getCanvas 成败的字段（推荐：`ok: boolean` + 成功时的 `boards: T[]`；或直接吃 `{ ok: true; boards: T[] } | { ok: false }`）。失败时返回 `{ boards: previous, loadError: MESSAGE }`；成功返回 `{ boards, loadError: null }`。
   - **不要**在纯函数里调用 `getCanvas` / 触网；不要改 `repository.ts` / `list-load.ts` / `list-load.test.ts`。
   - 单测覆盖：失败保留 previous + 非空 loadError；成功替换并清错；previous 空 + 失败 → boards 仍为 `[]` 但 loadError 非空（与「成功空列表」区分）。
2. **组件改动**（仅 `add-to-canvas-dialog.tsx` 的 boards 这一跳）：
   - 新增 `boardsLoadError: string | null`（**不要**复用画布列表的 `loadError`，两跳独立）；`boardsRef` 保留上次成功快照（换 canvasId 时可先清空 boards/ref/error 再拉）。
   - 选中现有画布后：`setBoardsLoading(true)`；`const res = await getCanvas(canvasId)`；用纯函数裁决：
     - 成功：映射 `BoardOption[]` → `nextBoardsAfterLoad({ previous, ok: true, boards: mapped })` → `setBoards` / 清 `boardsLoadError` / 同步 ref / 默认 `setBoardId(boards[0]?.id ?? "")`。
     - 失败：`nextBoardsAfterLoad({ previous: boardsRef.current, ok: false, ... })` → **禁止**再写死 `setBoards([])`；保留 previous；设 `boardsLoadError`；若 previous 为空则 `boardId` 可保持 `""`，若 previous 非空可保留原 `boardId`（若仍在列表中）或落到 `previous[0]`。
   - 可选：在线失败 destructive toast（文案用常量），`isOnline()` 来自 `@/lib/offline/network`；离线不弹 toast。不做 toast 也可，但 UI 错误条 + 重试必须有。
   - 渲染（仅「页面」区域，画布列表区不动）：
     - `boardsLoading` → 可维持 disabled 下拉或简短「加载页面…」（与现风格一致即可）。
     - `boardsLoadError && boards.length === 0` → `role="alert"` 错误提示 + outline/sm 重试（重新 `getCanvas(canvasId)`）；**不要**只显示空下拉。
     - `boards.length > 0 && boardsLoadError` → 仍显示页面下拉（旧快照）+ 行内 `role="alert"` + 重试。
     - 无错 → 维持现有页面下拉。
   - 重试：清 `boardsLoadError` 后重新拉取当前 `canvasId` 的 getCanvas（可用 `boardsReloadCount` 或抽出 `loadBoards`）。
   - `canSubmit`：失败且无可用 boardId 时保持不可提交；有快照 boardId 时可提交（与列表跳「有快照仍可用」一致）。
3. **勿做**：
   - 不改 listCanvases / `loadError` / `list-load.ts` / canvas 列表页。
   - 不改 regions effect、区块下拉、提交/新建画布/追加卡片业务、`AddToCanvasButton`、`globals.css`。
   - 不借机重构对话框布局；不扩到其它对话框。
   - 提交时只 add 本任务业务文件（`boards-load.ts` / `boards-load.test.ts` / `add-to-canvas-dialog.tsx`）与本 handoff 的 `PROGRESS.md`；其它 `docs/handoff/*` 保持未跟踪。

## 执行步骤（按顺序，一步做完再做下一步）
1. `git checkout master && git pull origin master`（osxkeychain 挂起就用 `git -c 'credential.helper=!gh auth git-credential' pull origin master`），确认 HEAD 为 `3c852f9` 或更新；`git checkout -b fix/add-to-canvas-boards-load-honesty`。**提交时只 add 本任务相关业务文件与本 handoff 的 PROGRESS.md**；不要把其它未跟踪的 `docs/handoff/*` 塞进业务 PR。
2. 核对背景 1–4 是否属实，读现有 boards effect 与 #394 的 listCanvases 接线作参考；结果写入 PROGRESS.md。若已修好则在 PROGRESS 说明并停止。
3. 新增 `lib/canvas/boards-load.ts` + 单测；再改 `add-to-canvas-dialog.tsx` 接线。
4. 本地验证（仓库根目录）：
   - `corepack pnpm -C apps/web exec tsc --noEmit`
   - `corepack pnpm -C apps/web lint`
   - `corepack pnpm -C apps/web exec vitest run`（至少跑新单测；全量更佳）
   记录退出码与 vitest 通过数（基线 **1996 passed / 2 skipped**，本任务应至少 +N）。不在本地跑 e2e。
5. 提交 → push → `gh pr create` → 等 CI 五项（verify / db-test / e2e-test / sw-e2e / collab-e2e）全绿 → `gh pr merge --squash --delete-branch` → 本地切回 master 并 pull。不 force push、不直推 master。每步追加 PROGRESS.md。

## 完成定义
- PR 已 squash 合并进 master，本地 master 已同步。
- 选中已有画布后 `getCanvas` 失败不再静默空「页面」下拉；有错误提示 + 重试；成功空 boards 行为保持诚实。
- 新增纯函数 + 单测；未改 listCanvases / regions / repository / canvas page。
- tsc / lint / vitest 全绿；CI 五项全绿。

## 额度/限流
若额度剩约 3% 或遇限流/配额报错：写 HANDOFF.md + PROMPT.md（含已完成步骤、未完成步骤、确切文件与命令）后退出，不要硬撑。
