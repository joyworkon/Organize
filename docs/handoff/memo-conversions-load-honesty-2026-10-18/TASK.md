# 任务：速记「转为笔记」关联状态读取失败时伪装成「未转换」（规划：五狗；执行：ZCode）

**执行 Agent：ZCode（GLM-5.3）**。Codex 约到 2026-10-22 前不可用，故本任务派给 ZCode，不用 Codex / Kimi。难度：小补丁（单组件 + 一个纯函数）。

仓库 `/Users/k/Documents/ZCode/Organize`，基线 master `d13ac15`（#412 favorite-button-check-load-honesty 已合并）。只做下面这件事，不要扩大范围。

## 背景
`docs/design/migration-plan.md` 测试矩阵「data & network」：失败可重试、不假装成功、状态配文字。#381–#412 已修完多处「加载失败伪装成空」的同类问题（#397 已修速记页标签条与深链定位，本任务是同文件里剩下的一处）。

规划方核查（基线 `d13ac15`，`apps/web/components/library/memos-view.tsx`，约 137–172 行 `loadConversions`，约 649–690 行渲染）：

1. **属实**。`loadConversions` 查 `memo_notes`（`select("memo_id, note_id")`）只解构 `{ data: links }`，查询失败 → `links` 为 null → 构造出**空 Map** 并 `setConversions(next)`，把已有的关联状态整体清空。结果：已转为笔记的速记全部显示成「转为笔记」按钮（看起来没转换过），「关联笔记已删除」状态也消失。
2. 第二次查询 `notes`（`select("id, title, deleted_at").in("id", noteIds)`）同样只解构 `{ data: linkedNotes }`；失败时 `notesById` 为空 → 每条关联都被当成 `noteDeleted: false`，**已移入垃圾箱的关联笔记会显示成可点的「打开笔记」**（点进去是已删除笔记）。
3. 两处失败都没有任何提示；`catch` 只 `console.error`。

## 目标
1. **纯函数**（新建 `apps/web/lib/memos/conversions.ts` + 单测 `apps/web/lib/memos/conversions.test.ts`；`lib/memos/` 已存在，勿改 `tags.ts` / `draft.ts` / `save-memo.ts` / `tag-counts.ts`）：
   - 导出类型 `MemoConversion = { noteId: string; noteTitle: string | null; noteDeleted: boolean }`。
   - 导出常量 `MEMO_CONVERSIONS_ERROR_HINT = "笔记关联状态读取失败，显示可能不准确"`。
   - 导出 `buildMemoConversions(links: Array<{ memo_id: string; note_id: string }>, notes: Array<{ id: string; title: string | null; deleted_at: string | null }>): Map<string, MemoConversion>`（与现有组件里的构造逻辑一致：找不到对应 note 时 `noteTitle: null`、`noteDeleted: false`）。
   - 导出 `resolveMemoConversionsLoad({ linksError, notesError, links, notes, previous })` → `{ ok: true; conversions: Map<string, MemoConversion> } | { ok: false; conversions: Map<string, MemoConversion> }`：
     - `linksError` 或 `notesError` 任一非空 → `{ ok: false, conversions: previous }`（**保留上次结果，不清空**）。
     - 否则 → `{ ok: true, conversions: buildMemoConversions(links ?? [], notes ?? []) }`。
   - 单测至少 5 个：正常构造（含已删除笔记 `noteDeleted: true`）；links 为空 → 空 Map 且 ok；linksError → ok false 且返回的就是 previous；notesError → ok false 且返回 previous；找不到对应 note 的 link → noteTitle null / noteDeleted false。
2. **组件改动**（仅 `apps/web/components/library/memos-view.tsx`）：
   - 新增 state `conversionsError`（boolean，默认 false）。可用 `useRef` 保存最近一次成功的 conversions 作为 `previous`（或用 `setConversions(prev => …)` 函数式更新），避免把 `conversions` 加进 `loadConversions` 的依赖导致循环。
   - `loadConversions`：两次查询都解构 `{ data, error }`；links 查询有 error 时**不要再发 notes 查询**，直接交 `resolveMemoConversionsLoad`。结果 ok → `setConversions(conversions)` + `setConversionsError(false)`；失败 → 不清空（保留 previous）+ `setConversionsError(true)`。`catch` 分支也 `setConversionsError(true)`（不清空）。
   - `conversionsError && memos.length > 0` 时，在主列表上方（现有「刷新失败，当前显示的是上次内容」提示附近，约 543 行）显示一行提示：文字用常量 `MEMO_CONVERSIONS_ERROR_HINT`（`text-xs text-muted-foreground` 或沿用该处 destructive 小框样式均可），旁边一个 `重试` 小按钮调用 `loadConversions()`。不加 toast。
   - 「转为笔记」RPC（`handleConvert`）是幂等的（已存在会返回 exists 并打开关联笔记），**保持不变**；渲染三种状态（已删除 / 打开笔记 / 转为笔记）的逻辑保持不变。
3. **勿做**：不改主列表加载 / 加载更多 / 保存·编辑·删除·转笔记 RPC 逻辑、标签条与深链定位（#397 已修）、`/api/memos*` 路由、e2e 文件、`globals.css`；不新增依赖；不做组件渲染测试（只测纯函数）；不扩到其它视图。

## 执行步骤（按顺序，一步做完再做下一步）
1. `git checkout master && git pull origin master`（osxkeychain 挂起就用 `git -c 'credential.helper=!gh auth git-credential' pull origin master`），确认 HEAD 为 `d13ac15` 或更新；`git checkout -b fix/memo-conversions-load-honesty`。**提交时只 add 本任务业务文件与本目录 PROGRESS.md**；其它未跟踪 `docs/handoff/*` 以及别的目录里未提交的 PROGRESS.md 改动保持不动。
2. 核对背景 1–3 是否属实，结果写入 PROGRESS.md。若已修好则说明并停止。
3. 新建 `lib/memos/conversions.ts` + 单测；再改 `components/library/memos-view.tsx`。若 `components/library/*.test.tsx`（如 `unified-view.test.tsx`、`library-account-boundary.test.tsx`）因 mock 不返回 `error` 字段而受影响：`error` 为 undefined 视同无错误即可，不要改这些测试。
4. 本地验证（仓库根目录）：
   - `corepack pnpm -C apps/web exec tsc --noEmit`
   - `corepack pnpm -C apps/web lint`
   - `corepack pnpm -C apps/web exec vitest run`（全量）
   记录退出码与 vitest 通过数（基线 **2094 passed / 2 skipped**，本任务应至少 +5）。不在本地跑 e2e。
5. 提交 → push → `gh pr create` → 等 CI 五项（verify / db-test / e2e-test / sw-e2e / collab-e2e）全绿 → `gh pr merge --squash --delete-branch` → 本地切回 master 并 pull。不 force push、不直推 master。每步追加 PROGRESS.md。CI 若失败：看日志修复后再推（普通 push），同一失败修两次仍不行就写 HANDOFF.md 退出。gh/GitHub API 偶发 EOF / HTTP 499 / tls 错误属网络抖动，间隔重试即可。合并时若本地 PROGRESS.md 未提交改动卡住切分支：先 stash 本文件再切 master / 删分支，最后 stash pop；远端分支没删掉就 `git push origin --delete <分支>` 补删。
6. **合并后不要再开只改 PROGRESS.md 的文档 PR**：合并后的最终状态写进本地 PROGRESS.md 即可（保持未提交），然后**退出进程**。

## 完成定义
- PR 已 squash 合并进 master，本地 master 已同步，进程已退出。
- `memo_notes` 或 `notes` 查询失败时不再清空关联状态、不再把已删除笔记显示成「打开笔记」；显示一行「笔记关联状态读取失败，显示可能不准确」+ 重试；成功时行为不变。
- `buildMemoConversions` + `resolveMemoConversionsLoad` + 常量 + 至少 5 个单测；未改勿做清单里的文件。
- tsc / lint / vitest 全绿；CI 五项全绿。

## 额度/限流
若额度剩约 3% 或遇限流/配额报错：写 HANDOFF.md + PROMPT.md（含已完成步骤、未完成步骤、确切文件与命令）后退出，不要硬撑。
