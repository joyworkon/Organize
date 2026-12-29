# 任务：⌘K 命令面板搜索失败被伪装成「未找到相关内容」（规划：五狗；执行：Kimi K3Max）

**执行 Agent：Kimi（`kimi-code/k3` + thinking.effort=max，即 K3Max）**。Codex 约到 2026-10-22 前不可用。难度：小补丁（一个纯函数 + command-palette 接线 + 失败提示 UI）。

仓库 `/Users/k/Documents/ZCode/Organize`，基线 master `10f2cb3`（#418 calendar-countdown-load-honesty 已由 Kimi K3Max 合并）。只做下面这件事，不要扩大范围。

## 背景
`docs/design/migration-plan.md` 测试矩阵「data & network」：失败可重试、不假装成功、状态配文字。画布资料搜索 `#396` 已用 `nextMaterialItemsAfterLoad` 诚实化；**全局 ⌘K 命令面板跨库搜索仍静默**。

规划方核查（基线 `10f2cb3`，`apps/web/components/command-palette.tsx`）：

1. **属实（真实后端）**。`performSearch` 约 490–570 行：`Promise.all` 六路查询（reading_items / notes / tasks / lessons / tags / memos）后**从不检查** `*.error`；一律 `(readingRes.data || [])` 与 `readingRes.count || 0`。任一查询失败时 data/count 为空 → UI 走 `showEmptyState`（「未找到相关内容」），像真的没有命中。
2. **属实（catch）**。约 573–575 行：`catch { setResults([]); }`——异常时清空结果、**无 loadError**，同样落入空态文案。
3. **无 UI**：没有 `loadError` state、没有重试；`CommandEmpty` / `showEmptyState` 无法区分「真无结果」与「搜索挂了」。
4. **合法空**：六路都成功且全空时显示「未找到相关内容」——产品语义，不要改。
5. **对照**：`apps/web/lib/canvas/material-search-load.ts` 的 `nextMaterialItemsAfterLoad`（失败保留上次快照 + loadError）。本任务按同一口径做命令面板搜索快照。

## 目标
1. **纯函数**（新建 `apps/web/lib/search/command-palette-search-load.ts` + `command-palette-search-load.test.ts`；可对照 `material-search-load.ts`，**不要改** material-search-load / page-search）：
   - 导出常量 `COMMAND_PALETTE_SEARCH_ERROR_MESSAGE = "搜索失败"`（UI 提示用）。
   - 导出类型 `CommandPaletteSearchCounts = { reading: number; note: number; task: number; lesson: number; tag: number; memo: number }`。
   - 导出 `nextCommandPaletteSearchAfterLoad<T>(input: { previousResults: T[]; previousCounts: CommandPaletteSearchCounts } & ({ ok: true; results: T[]; counts: CommandPaletteSearchCounts } | { ok: false })): { results: T[]; counts: CommandPaletteSearchCounts; loadError: string | null }`：
     - ok → `{ results, counts, loadError: null }`（成功空列表合法）。
     - 失败 → `{ results: previousResults, counts: previousCounts, loadError: COMMAND_PALETTE_SEARCH_ERROR_MESSAGE }`（**同引用保留** previousResults / previousCounts 以便 React 跳过无意义重渲染）。
   - 单测至少 5 个：成功替换并清错；失败保留 previous（`toBe`）；从未成功的失败 → 空 results + 零 counts + error；成功空 results ok；失败时 previousCounts 同引用。
2. **接线**（只改 `apps/web/components/command-palette.tsx` 的搜索路径）：
   - 新增 `loadError: string | null` state；`lastSuccessRef = useRef<{ results: SearchResult[]; counts: SearchCounts }>({ results: [], counts: 零对象 })`。
   - `performSearch` 真实后端：六路任一 `error` → `ok: false`（**不要**用空 data 覆盖）；全部无错再组装 results/counts → `ok: true`。`catch` → `ok: false`。用纯函数结果 `setResults` / `setCounts` / `setLoadError`；成功时更新 `lastSuccessRef`。
   - mock 路径：保持本地过滤逻辑，视为 `ok: true`（mock 无网络错误语义）；不要为 mock 扩复杂失败分支。
   - 非可搜索 query / 打开面板重置：清 `loadError`，并重置 `lastSuccessRef`（与现有清 results/counts 一致）。
   - `!user`：保持清空 results 的现有行为即可（可同时 `setLoadError(null)`）；不要借机做登录流。
3. **消费 UI**（同文件）：
   - 当 `showSearch && !loading && loadError`：显示一行紧凑 `role="alert"`（`text-sm text-destructive` 或等同）文案用常量 + `Button variant="outline" size="sm"`「重试」调 `performSearch(searchQuery)`；有上次成功快照时仍可展示旧 results（若有）。
   - **`showEmptyState` 必须排除 `loadError`**（失败时禁止显示「未找到相关内容」）；`CommandEmpty` 若会与失败态冲突，确保失败态优先可见。
   - 真·成功空：不显示失败条，仍显示现有空态。
4. **勿做**：不改导航命令注册、粘贴链接、新建笔记/画布、recent searches、plugin commands、`page-search.ts`、`material-search-load*`、e2e、API、globals.css；不新增依赖；不做组件渲染测试（只测纯函数）；不把六路改成串行；不改 SEARCH_LIMIT / 查询字段。

## 执行步骤（按顺序）
1. `git checkout master && git pull origin master`（osxkeychain 挂起用 `git -c 'credential.helper=!gh auth git-credential' pull origin master`），确认 HEAD 为 `10f2cb3` 或更新；`git checkout -b fix/command-palette-search-load-honesty`。提交只 add 本任务业务文件与本目录 PROGRESS.md。
2. 核对背景 1–5，写入 PROGRESS.md。若已修好则说明并停止。
3. 新建纯函数 + 单测；改 `command-palette.tsx` 接线与失败 UI。
4. 本地验证（仓库根）：
   - `corepack pnpm -C apps/web exec tsc --noEmit`
   - `corepack pnpm -C apps/web lint`
   - `corepack pnpm -C apps/web exec vitest run`（全量）
   记录退出码与 vitest 通过数（基线 **2128 passed / 2 skipped**，本任务应至少 +5）。不跑 e2e。
5. 提交 → push → `gh pr create` → 等 CI 五项（verify / db-test / e2e-test / sw-e2e / collab-e2e）全绿 → `gh pr merge --squash --delete-branch` → 本地切 master 并 pull。不 force push、不直推 master。合并时 PROGRESS.md 卡住就 stash → 切 master → pop；远端分支没删就 `git push origin --delete <分支>`。
6. **合并后不要开只改 PROGRESS.md 的文档 PR**；最终状态写本地 PROGRESS.md 后**退出进程**。

## 完成定义
- PR 已 squash 合并进 master，本地 master 已同步，进程已退出。
- ⌘K 搜索任一查询失败或抛错时不再显示「未找到相关内容」；有提示 + 重试；失败保留上次成功快照；成功空行为不变。
- 纯函数 + ≥5 单测；未改勿做清单文件。
- tsc / lint / vitest 全绿；CI 五项全绿。

## 额度/限流
若额度剩约 3% 或遇限流/配额报错：写 HANDOFF.md + PROMPT.md（含已完成/未完成步骤、确切文件与命令）后退出，不要硬撑。
