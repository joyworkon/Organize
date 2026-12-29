# 任务：稍后读正文页「划线高亮」加载失败被伪装成「暂无高亮」（规划：五狗；执行：Kimi K3Max）

**执行 Agent：Kimi（`kimi-code/k3` + thinking.effort=max，即 K3Max）**。Codex 约到 2026-10-22 前不可用。难度：小补丁（一个纯函数 + library 正文页接线 + HighlightsPanel 失败 UI）。

仓库 `/Users/k/Documents/ZCode/Organize`，基线 master `c3e2b89`（#420 editor-dialogs-load-honesty 已由 Kimi K3Max 合并）。只做下面这件事，不要扩大范围。

## 背景
`docs/design/migration-plan.md` 测试矩阵「data & network」：失败可重试、不假装成功、状态配文字。稍后读列表 `#387`、阅读统计 `#400`、资料标签等已诚实化；**阅读正文页的高亮列表仍把查询失败伪装成空态**。

规划方核查（基线 `c3e2b89`）：

1. **属实（加载）**。`apps/web/app/(main)/library/[id]/page.tsx` 约 304–318 行 `loadHighlights`：`supabase.from("highlights").select(...)`；仅 `if (active && !error && data) { setHighlights(...); await loadHighlightReferences(); }`——失败时**什么都不做**。
2. **属实（切篇清空）**。同文件约 214 行：切换 `itemId` 时先 `setHighlights([])`（合理）；若随后查询失败，列表一直停在 `[]`。
3. **属实（假空态）**。`apps/web/components/reading/highlights-panel.tsx` 约 182–185 / 221–224 行：`highlights.length === 0` 时显示「暂无高亮，选中文本即可添加高亮」——**无 loadError、无重试**，用户会以为这篇真的没有高亮。
4. **合法空**：查询**成功**且 0 条时显示上述空态——产品语义，不要改。
5. **对照**：`apps/web/lib/reading/list-load.ts` 的 `nextReadingItemsAfterLoad`；本任务新建同构纯函数。切篇时不得把上一篇的高亮快照当成本篇（ref 需带 `itemId`，或切篇时清空 previous）。

## 目标
1. **纯函数**（新建）：
   - `apps/web/lib/reading/highlights-load.ts` + `highlights-load.test.ts`：
     - 导出常量 `READING_HIGHLIGHTS_LOAD_ERROR_MESSAGE = "高亮加载失败"`。
     - 导出 `nextHighlightsAfterLoad<T>(input: { previous: T[] } & ({ ok: true; highlights: T[] } | { ok: false; error?: { message?: string } | null })): { highlights: T[]; loadError: string | null }`：
       - ok → `{ highlights, loadError: null }`（成功空列表合法）。
       - 失败 → `{ highlights: previous, loadError: message?.trim() || READING_HIGHLIGHTS_LOAD_ERROR_MESSAGE }`（**同引用保留** previous）。
     - 单测 ≥5：成功替换并清错；失败保留 previous（`toBe`）；从未成功的失败 → 空 + error；成功空 ok；失败时 previous 同引用；可选：error.message 透传。
2. **接线正文页**（只改 `library/[id]/page.tsx` 的高亮加载相关）：
   - `highlightsLoadError: string | null`；`highlightsRef`（或 `{ itemId; highlights }`）保存**当前篇**上次成功快照；切 `itemId` 时清空 ref / state / loadError（保持现有切篇清空行为）。
   - `loadHighlights`：用纯函数裁决；失败保留本篇 previous（首屏则 `[]` + error）；成功同步 ref + 再 `loadHighlightReferences`；不要再静默吞错。
   - 提供 `retryLoadHighlights`（或等价）清错后重拉。
   - 把 `loadError` + `onRetry` 传给 `HighlightsPanel`。
3. **接线 HighlightsPanel**（薄改 `highlights-panel.tsx`）：
   - 新增可选 props：`loadError?: string | null`、`onRetry?: () => void`。
   - `loadError && highlights.length === 0`：`role="alert"` 错误文案 + 「重试」按钮，**不要**显示「暂无高亮…」。
   - `highlights.length > 0 && loadError`：列表上方行内 alert + 重试，仍展示旧列表。
   - 无错且空：维持「暂无高亮，选中文本即可添加高亮」（桌面侧栏与移动底栏两处都要改）。
4. **勿做**：不改高亮创建/删除/转笔记·任务、`HighlightMenu`、正文 mark 注入、`loadHighlightReferences` 语义（除成功路径仍调用）、`loadOtherItems`、「下一篇推荐」、条目主加载 `loadError`、globals.css、e2e；不新增依赖；不做组件渲染测试（只测纯函数）。

## 执行步骤（按顺序）
1. `git checkout master && git pull origin master`（osxkeychain 挂起用 `git -c 'credential.helper=!gh auth git-credential' pull origin master`），确认 HEAD 为 `c3e2b89` 或更新；`git checkout -b fix/reading-highlights-load-honesty`。提交只 add 本任务业务文件与本目录 PROGRESS.md。
2. 核对背景 1–5，写入 PROGRESS.md。若已修好则说明并停止。
3. 新建纯函数 + 单测；改 `library/[id]/page.tsx` 与 `highlights-panel.tsx`。
4. 本地验证（仓库根）：
   - `corepack pnpm -C apps/web exec tsc --noEmit`
   - `corepack pnpm -C apps/web lint`
   - `corepack pnpm -C apps/web exec vitest run`（全量）
   记录退出码与 vitest 通过数（基线 **2143 passed / 2 skipped**，本任务应至少 +5）。不跑 e2e。
5. 提交 → push → `gh pr create` → 等 CI 五项（verify / db-test / e2e-test / sw-e2e / collab-e2e）全绿 → `gh pr merge --squash --delete-branch` → 本地切 master 并 pull。不 force push、不直推 master。合并时 PROGRESS.md 卡住就 stash → 切 master → pop；远端分支没删就 `git push origin --delete <分支>`。
6. **合并后不要开只改 PROGRESS.md 的文档 PR**；最终状态写本地 PROGRESS.md 后**退出进程**。

## 完成定义
- PR 已 squash 合并进 master，本地 master 已同步，进程已退出。
- 高亮查询失败时不再显示「暂无高亮…」；有提示 + 重试；失败保留本篇上次成功快照；成功空行为不变；切篇不串上一篇快照。
- 纯函数 + ≥5 单测；未改勿做清单文件。
- tsc / lint / vitest 全绿；CI 五项全绿。

## 额度/限流
若额度剩约 3% 或遇限流/配额报错：写 HANDOFF.md + PROMPT.md（含已完成/未完成步骤、确切文件与命令）后退出，不要硬撑。
