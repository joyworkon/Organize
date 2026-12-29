# 任务：画布左侧「资料」面板搜索失败被伪装成「没有匹配的资料」（规划：五狗；执行：ZCode）

仓库 /Users/k/Documents/ZCode/Organize，基线 master `a42e6c3`（#395 已合并）。只做下面这件事，不要扩大范围。

## 背景
`docs/design/migration-plan.md` 测试矩阵「data & network」：失败可重试、不假装成功、状态配文字。#381–#395 已修完笔记列表 / 收藏夹 / 标签 / 倒数日 / 画布列表页 / 稍后读 / 复盘 / 任务模板·附件·提醒·层级 / 加入集合 / 添加到画布对话框（画布列表 + 页面）等同类问题。

规划方核查（基线 `a42e6c3`）`apps/web/components/canvas/canvas-material-panel.tsx`（168 行）：

1. 搜索 effect（约 40–62 行）：`fetch('/api/library/items?...')` 后 `if (!res.ok) return;`——非 2xx 静默返回，无错误状态；`catch { /* 网络异常静默；下次输入重试 */ }` 同样静默。
2. 后果 A（首次/空结果后失败）：`items` 仍为 `[]`，渲染走 `items.length === 0` → 显示「没有匹配的资料」，把加载失败伪装成「资料库里没有匹配项」。
3. 后果 B（已有结果后换关键词失败）：`items` 保留上一个关键词的结果，界面毫无提示，用户会以为那是新关键词的匹配结果。
4. 另一个小问题：`if (!res.ok) return;` 在 `seq !== seqRef.current` 检查之前，过期请求也会走同一静默路径；修复时让失败分支同样先判 seq（过期请求的结果/失败都丢弃）。
5. 无重试入口：只能改输入框文字才会重新搜索。

应对齐 #390–#395：新增小纯函数 + 单测，面板薄接线 `loadError` / 保留快照 / 错误提示 + 重试。

## 目标
1. **新增纯函数**（建议路径）：`apps/web/lib/canvas/material-search-load.ts` + `material-search-load.test.ts`。
   - 导出常量如 `CANVAS_MATERIAL_SEARCH_ERROR_MESSAGE = "资料搜索失败"`（可微调，中文、简短）。
   - 导出 `nextMaterialItemsAfterLoad<T>`（与 `lib/canvas/boards-load.ts` 的 `nextBoardsAfterLoad` 同构）：入参 `{ previous: T[]; ok: true; items: T[] } | { previous: T[]; ok: false }`；失败返回 `{ items: previous(同引用), loadError: MESSAGE }`，成功返回 `{ items, loadError: null }`。
   - 不触网、不依赖组件类型；不要改 `boards-load.ts` / `list-load.ts`。
   - 单测覆盖：失败保留 previous（同引用）+ 非空 loadError；成功替换并清错；previous 空 + 失败 → items 为 `[]` 但 loadError 非空（与成功空结果区分）；成功空结果 loadError 为 null。
2. **组件改动**（仅 `canvas-material-panel.tsx`）：
   - 新增 `loadError: string | null` 和 `reloadCount`（或等价机制）供重试；`itemsRef` 同步上次成功快照（或用函数式 setState 取 previous）。
   - 搜索 effect：`!res.ok` 与 `catch` 都走纯函数失败分支（先判 `seq === seqRef.current`，过期丢弃）；成功分支走纯函数成功分支并清错。effect 依赖加上 `reloadCount`。
   - 渲染（loading 分支保持不变）：
     - `loadError && items.length === 0` → `role="alert"` 错误提示（文案用常量）+ `Button size="sm" variant="outline"` 「重试」；**不要**再显示「没有匹配的资料」。
     - `loadError && items.length > 0` → 列表上方行内 `role="alert"` 提示（如「资料搜索失败，以下为上次结果」）+ 重试，仍显示旧列表。
     - 无错 → 维持现状（空结果仍显示「没有匹配的资料」）。
   - 重试：清 `loadError` 并 `setReloadCount(c => c + 1)`，用当前 query 重新搜索。
   - 不加 toast（面板内错误条足够，且搜索是高频动作）。
   - 样式复用现有 class（如 `canvas-material-empty`）或少量 Tailwind；**不改 `globals.css`**。
3. **勿做**：不改 `canvas-workspace.tsx`、插入卡片/摘录/图片逻辑、预览/选区逻辑、`/api/library/items` 路由、e2e 文件；不重构面板布局；不扩到其它面板。

## 执行步骤（按顺序，一步做完再做下一步）
1. `git checkout master && git pull origin master`（osxkeychain 挂起就用 `git -c 'credential.helper=!gh auth git-credential' pull origin master`），确认 HEAD 为 `a42e6c3` 或更新；`git checkout -b fix/canvas-material-search-load-honesty`。**提交时只 add 本任务业务文件与本目录 PROGRESS.md**；其它未跟踪 `docs/handoff/*` 保持未跟踪。
2. 核对背景 1–5 是否属实，参考 `lib/canvas/boards-load.ts` 与 `add-to-canvas-dialog.tsx`（#395）接线；结果写入 PROGRESS.md。若已修好则说明并停止。
3. 新增 `lib/canvas/material-search-load.ts` + 单测；再改 `canvas-material-panel.tsx` 接线。
4. 本地验证（仓库根目录）：
   - `corepack pnpm -C apps/web exec tsc --noEmit`
   - `corepack pnpm -C apps/web lint`
   - `corepack pnpm -C apps/web exec vitest run`（全量更佳）
   记录退出码与 vitest 通过数（基线 **2005 passed / 2 skipped**，本任务应至少 +N）。不在本地跑 e2e。
5. 提交 → push → `gh pr create` → 等 CI 五项（verify / db-test / e2e-test / sw-e2e / collab-e2e）全绿 → `gh pr merge --squash --delete-branch` → 本地切回 master 并 pull。不 force push、不直推 master。每步追加 PROGRESS.md。CI 若失败：看日志修复后再推（普通 push），同一失败修两次仍不行就写 HANDOFF.md 退出。

## 完成定义
- PR 已 squash 合并进 master，本地 master 已同步。
- 资料面板搜索失败不再显示「没有匹配的资料」，也不再把旧关键词结果冒充新结果而无提示；有错误提示 + 重试；成功空结果行为不变。
- 新增纯函数 + 单测；未改 workspace / 插入逻辑 / API / e2e / globals.css。
- tsc / lint / vitest 全绿；CI 五项全绿。

## 额度/限流
若额度剩约 3% 或遇限流/配额报错：写 HANDOFF.md + PROMPT.md（含已完成步骤、未完成步骤、确切文件与命令）后退出，不要硬撑。
