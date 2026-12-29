# 任务：加入集合对话框加载失败被伪装成「还没有集合」（规划：五狗；执行：ZCode）

仓库 /Users/k/Documents/ZCode/Organize，基线 master `0c8fdd6`（#392 已合并）。只做下面这件事，不要扩大范围。

## 背景
`docs/design/migration-plan.md` 测试矩阵「data & network」：失败可重试、不假装成功、状态配文字。#381–#392 已修完笔记列表 / 收藏夹 / 标签列表 / 标签详情 / 倒数日 / 构思画布列表 / 资料库稍后读 / 经验复盘列表 / 任务模板对话框 / 任务附件对话框 / 任务提醒编辑器 / 任务层级面板的同类问题。资料库「集合」主视图 `collections-view.tsx` 已有 loadError；**加入集合对话框** `apps/web/components/collections/add-to-collection-dialog.tsx` 仍不诚实。规划方核查属实：

1. `useEffect` 内拉 `/api/collections`（约 38–58 行）：`if (!res.ok)` 时只 `toast({ title: data?.error || "集合加载失败", variant: "destructive" })` 然后 `return`，**不设 loadError**。`collections` 初值是 `[]`，`finally` 把 `loading` 设 false → 落到约 162–165 行 `collections.length === 0` 的文案「还没有集合。新建一个，把相关资料归到一起。」，把加载失败伪装成空库。
2. **无 `catch`**：`fetch` 抛错（网络异常、JSON 解析之外的异常）时同样不 toast、不设错，最终仍是假空态。
3. 已有列表后再打开（`target` 变化触发重载）：失败路径不改 `collections`，但若上次成功列表仍在 state，会碰巧保留旧列表却无行内错误/重试；若切 target 时未先清空，可能短暂显示上一目标的建议芯片（`suggestedIds`）。更糟的是首屏失败永远假空。
4. toast 没有离线门控（参考 task-templates / task-attachments / reading：在线才 destructive toast，离线由顶栏角标表达；`isOnline()` 来自 `@/lib/offline/network`）。
5. 全文件无 `loadError` state、无重试入口。真正空库时应继续显示「还没有集合」+ 下方「新建集合」输入（成功 0 条），行为不变。

应对齐 #389–#392 模式：抽出可单测纯函数 + 对话框接线 loadError / 保留快照 / 错误空态 + 重试。

**注意**：已有 `apps/web/lib/collections/types.ts`（`CollectionSummary` / `suggestCollections`）及其单测，**不要改它**。本任务新建独立文件，例如 `apps/web/lib/collections/list-load.ts`（勿与 `types.ts` 冲突）。不改 `collections-view.tsx`（已诚实）。

## 目标
1. **纯函数（便于单测）**：新建 `apps/web/lib/collections/list-load.ts`，导出例如
   - 常量 `COLLECTIONS_LIST_LOAD_ERROR_MESSAGE = "集合加载失败"`（或等价中文，与 UI/toast 一致即可）；
   - `nextCollectionsAfterLoad({ previous, data, error }: { previous: CollectionSummary[]; data: CollectionSummary[] | null; error: { message?: string } | null }): { collections: CollectionSummary[]; loadError: string | null }`：
     - 有 `error`（或 `data === null` 且视为失败）→ `collections: previous`，`loadError` 为有意义文案（优先 `error.message` trim 后非空，否则用常量）；
     - 成功 → `collections: data ?? []`，`loadError: null`。
   同目录新建 `list-load.test.ts`，至少覆盖：成功替换并清错；失败保留非空 previous 并透传 message；message 空白回退常量；data 为 null 无 error 亦按失败；首屏失败 previous=[] 时 collections 仍为 [] 且有 loadError；成功空数组 → `[]` 且 loadError null。
2. **组件改动**（`apps/web/components/collections/add-to-collection-dialog.tsx`）：
   - 新增 `loadError: string | null` state；可用 `collectionsRef` 保留上次成功快照供 effect 读取（避免闭包旧值）。`target` 变化开始加载时建议 `setLoadError(null)`；是否在切 target 时先 `setCollections([])` + 清 suggestedIds：若保留跨次打开快照，失败时显示旧列表 + 行内提示亦可（写进 PROGRESS 说明选择）。
   - 加载逻辑：
     - `!res.ok` 或 `catch`：用纯函数设 collections/loadError（保留 previous）、在线则 destructive toast（文案可用 API `data?.error` 或常量），**不要**在失败路径依赖「初值 [] + 空态文案」冒充真空；
     - 成功：清 loadError，`setCollections(list)`，按现有逻辑算 `suggestedIds`；
     - loading：开始 true、结束 false（已有）。
   - 渲染（列表区，约 132–166 行）：
     - `loading` → 维持现有 Loader2；
     - `loadError && collections.length === 0` → `role="alert"` 错误提示（**不要**「还没有集合…」）+ outline/sm 重试（清 loadError 后重新拉 `/api/collections`）；样式可对齐 collections-view / task-templates-dialog 的简洁错误块；
     - `collections.length === 0 && !loadError && !loading` → 维持现有「还没有集合。新建一个…」；
     - `collections.length > 0 && loadError` → 继续显示列表/建议，上方 `role="alert"` 行内提示 + outline/sm 重试；
     - 底部「新建集合」输入在有 loadError 时仍可保留（优先保留，以免扩大行为变化）。
3. **勿做**：不改 `lib/collections/types.ts` / `suggestCollections`、不改 `collections-view.tsx`、不改加入/新建集合的 POST 业务、不改 `add-to-collections-button.tsx`、不改 library 其它 tab、不改 API route、不改 `globals.css`、不借机重构对话框布局。真的空库（成功 0 个集合）行为保持不变。

## 执行步骤（按顺序，一步做完再做下一步）
1. `git checkout master && git pull origin master`（osxkeychain 挂起就用 `git -c 'credential.helper=!gh auth git-credential' pull origin master`），确认 HEAD 为 `0c8fdd6` 或更新；`git checkout -b fix/add-to-collection-load-honesty`。**提交时只 add 本任务相关业务文件与本 handoff 的 PROGRESS.md**；不要把其它未跟踪的 `docs/handoff/*` 或 stash 外的旧 PROGRESS 塞进业务 PR。
2. 读 `apps/web/components/collections/add-to-collection-dialog.tsx` 的 load 与空态渲染、参考 `lib/tasks/templates-list-load.ts` / `task-templates-dialog.tsx` 的 loadError UI，逐条核对背景 1–5 是否属实，写进 PROGRESS.md。并 `rg -n "还没有集合|AddToCollectionDialog|/api/collections" apps/web` 确认测试/e2e 依赖。若与描述不符（例如已被修过），停下写 PROGRESS.md + HANDOFF.md 退出，交给规划方。
3. 按「目标 1–2」做最小修改。
4. 测试（不新装依赖，vitest）：新用例全过；全量 `vitest run` 保持通过（基线 **1990 passed / 2 skipped**，只能多不能少，不能有失败）。
5. 本地验证并把命令与退出码写进 PROGRESS.md（仓库根目录跑）：
   - `corepack pnpm -C apps/web exec tsc --noEmit`
   - `corepack pnpm -C apps/web lint`
   - `corepack pnpm -C apps/web exec vitest run`（记录 passed/skipped）
   - **不要在本地跑 e2e**（会占用 3000 端口上的服务）。
6. 提交 → push → `gh pr create` → 等 CI 五项（verify / db-test / e2e-test / sw-e2e / collab-e2e）全绿 → `gh pr merge --squash --delete-branch`。不 force push、不直推 master。每步追加 PROGRESS.md。CI 失败先看日志判断是否与本改动有关；无关的已知 flake 可 `gh run rerun --failed` 一次。
7. 遇额度/限流/配额报错或额度剩约 3%：写 HANDOFF.md + PROMPT.md 后退出，不要硬撑。

## 完成定义
- PR 已 squash 合并进 master，本地 master 已 pull。
- 加入集合对话框请求失败不再显示「还没有集合…」假空态：有错误提示 + 重试；已有列表在刷新失败时保留并有行内提示；离线不弹 destructive toast。
- 纯函数单测覆盖上述分支；tsc/lint/vitest 全绿；CI 五项全绿。
