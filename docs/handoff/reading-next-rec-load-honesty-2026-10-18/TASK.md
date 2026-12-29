# 任务：稍后读正文页「下一篇推荐」加载失败被伪装成「暂无更多文章」（规划：五狗；执行：Kimi K3Max）

**执行 Agent：Kimi（`kimi-code/k3` + thinking.effort=max，即 K3Max）**。Codex 约到 2026-10-22 前不可用。难度：小补丁（一个纯函数 + library 正文页接线 + 推荐区失败 UI）。

仓库 `/Users/k/Documents/ZCode/Organize`，基线 master `67cad68`（#421 reading-highlights-load-honesty 已由 Kimi K3Max 合并）。只做下面这件事，不要扩大范围。

## 背景
`docs/design/migration-plan.md` 测试矩阵「data & network」：失败可重试、不假装成功、状态配文字。阅读列表 `#387`、阅读统计、正文高亮 `#421` 等已诚实化；**正文页底部「下一篇推荐」仍把候选列表查询失败伪装成「暂无更多文章」**。

规划方核查（基线 `67cad68`）：

1. **属实（忽略 error）**。`apps/web/app/(main)/library/[id]/page.tsx` 约 368–384 行 `loadOtherItems`：`const { data } = await supabase.from("reading_items").select(...).eq("user_id", user.id).neq("id", itemId)...`——**不解构/不检查 `error`**；仅 `if (data) { setOtherItems(data as RecommendedItem[]); }`。失败时 `otherItems` 停在初值 `[]`（或切篇后未清空的旧值）。
2. **属实（假空态）**。同文件约 1344–1388 行：`recommendedItem`（来自 `getNextRecommendation(otherItems, itemId)`）为 falsy 时渲染「🎉 暂无更多文章，回稍后读看看」——**无 loadError、无重试**，用户会以为库里真的没有下一篇。
3. **属实（切篇未清）**。切 `itemId` 的 effect（约 214+）会清高亮等，但**不清 `otherItems`**：新篇查询失败时可能继续展示上一篇的候选，语义串台。
4. **合法空**：查询**成功**且没有可推荐条目（或评分后无下一篇）时显示「暂无更多文章…」——产品语义，不要改。
5. **对照**：刚合并的 `apps/web/lib/reading/highlights-load.ts` 的 `nextHighlightsAfterLoad`；本任务新建同构纯函数。`loadHighlightReferences` 的静默失败（「检查中」卡住）**不在本任务范围**。

## 目标
1. **纯函数**（新建）：
   - `apps/web/lib/reading/other-items-load.ts` + `other-items-load.test.ts`：
     - 导出常量 `READING_OTHER_ITEMS_LOAD_ERROR_MESSAGE = "下一篇推荐加载失败"`。
     - 导出 `nextOtherItemsAfterLoad<T>(input: { previous: T[] } & ({ ok: true; items: T[] } | { ok: false; error?: { message?: string } | null })): { items: T[]; loadError: string | null }`：
       - ok → `{ items, loadError: null }`（成功空列表合法）。
       - 失败 → `{ items: previous, loadError: message?.trim() || READING_OTHER_ITEMS_LOAD_ERROR_MESSAGE }`（**同引用保留** previous）。
     - 单测 ≥5：成功替换并清错；失败保留 previous（`toBe`）；从未成功的失败 → 空 + error；成功空列表；失败时 previous 同引用；可选：error.message 透传 / 空白回退。
2. **接线正文页**（只改 `library/[id]/page.tsx` 的 otherItems / 推荐区相关）：
   - `otherItemsLoadError: string | null`；切 `itemId` 时清空 `otherItems` / loadError（与高亮切篇清空对齐）。
   - `loadOtherItems`：解构 `error`；用纯函数裁决；失败保留本篇 previous（首屏则 `[]` + error）；成功同步 items 并清错；提供 `retryLoadOtherItems`（或依赖 attempt state）清错后重拉。
   - 推荐区 UI：
     - `otherItemsLoadError && !recommendedItem`：`role="alert"` 错误文案 + 「重试」按钮，**不要**显示「暂无更多文章…」。
     - `recommendedItem && otherItemsLoadError`：仍展示推荐卡片，上方或卡片旁行内 alert + 重试。
     - 无错且无推荐：维持「🎉 暂无更多文章，回稍后读看看」。
3. **勿做**：不改 `getNextRecommendation` / 评分算法、高亮加载（#421）、`loadHighlightReferences`、条目主加载、`loadHighlights`、HighlightsPanel、阅读列表、globals.css、e2e；不新增依赖；不做组件渲染测试（只测纯函数）。

## 执行步骤（按顺序）
1. `git checkout master && git pull origin master`（osxkeychain 挂起用 `git -c 'credential.helper=!gh auth git-credential' pull origin master`），确认 HEAD 为 `67cad68` 或更新；`git checkout -b fix/reading-next-rec-load-honesty`。提交只 add 本任务业务文件与本目录 PROGRESS.md。
2. 核对背景 1–5，写入 PROGRESS.md。若已修好则说明并停止。
3. 新建纯函数 + 单测；改 `library/[id]/page.tsx`。
4. 本地验证（仓库根）：
   - `corepack pnpm -C apps/web exec tsc --noEmit`
   - `corepack pnpm -C apps/web lint`
   - `corepack pnpm -C apps/web exec vitest run`（全量）
   记录退出码与 vitest 通过数（基线 **2149 passed / 2 skipped**，本任务应至少 +5）。不跑 e2e。
5. 提交 → push → `gh pr create` → 等 CI 五项（verify / db-test / e2e-test / sw-e2e / collab-e2e）全绿 → `gh pr merge --squash --delete-branch` → 本地切 master 并 pull。不 force push、不直推 master。合并时 PROGRESS.md 卡住就 stash → 切 master → pop；远端分支没删就 `git push origin --delete <分支>`。
6. **合并后不要开只改 PROGRESS.md 的文档 PR**；最终状态写本地 PROGRESS.md 后**退出进程**。

## 完成定义
- PR 已 squash 合并进 master，本地 master 已同步，进程已退出。
- 下一篇候选查询失败时不再显示「暂无更多文章…」；有提示 + 重试；失败保留本篇上次成功快照；成功无推荐行为不变；切篇清空候选，不串上一篇。
- 纯函数 + ≥5 单测；未改勿做清单文件。
- tsc / lint / vitest 全绿；CI 五项全绿。

## 额度/限流
若额度剩约 3% 或遇限流/配额报错：写 HANDOFF.md + PROMPT.md（含已完成/未完成步骤、确切文件与命令）后退出，不要硬撑。
