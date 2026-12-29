# 任务：笔记正文「内链目标状态」加载失败被静默吞掉（规划：五狗；执行：Kimi K3Max）

**执行 Agent：Kimi（`kimi-code/k3` + thinking.effort=max，即 K3Max）**。Codex 约到 2026-10-22 前不可用。难度：小补丁（一个纯函数 + notes/[id] 接线 + 失败提示/重试）。

仓库 `/Users/k/Documents/ZCode/Organize`，基线 master `f30211e`（#423 reading-highlight-references-load-honesty 已由 Kimi K3Max 合并）。只做下面这件事，不要扩大范围。

## 背景
`docs/design/migration-plan.md` 测试矩阵「data & network」：失败可重试、不假装成功、状态配文字。稍后读高亮引用态 `#423` 已诚实化；**笔记正文内链 RPC `get_note_content_link_states` 仍静默失败**——失败时 `contentLinkStates` 保持空/旧 map，已删除或无权的内链**不会**出现「（已删除）/（链接失效）」装饰，用户以为链接都正常。

规划方核查（基线 `f30211e`）：

1. **属实（静默 return）**。`apps/web/app/(main)/notes/[id]/page.tsx` 约 569–601 行：从 `content` 抽出 note/reading 内链后 `supabase.rpc("get_note_content_link_states", …).then(({ data, error }) => { if (!active || error || !data) return; setContentLinkStates(...) })`——**失败不设 loadError、无重试**；无内链时会 `setContentLinkStates({})`，有内链但 RPC 失败则 map 不更新（首次即永久空）。
2. **属实（假「全部正常」）**。`apps/web/components/editor/extensions/internal-link-state.ts`：仅当 `states[key]` 存在且 `state !== "active"` 才画失效装饰。RPC 失败 → 空 map → **所有失效内链看起来像正常链接**。
3. **对照**：`apps/web/lib/reading/highlight-references-load.ts` 的 `nextHighlightReferencesAfterLoad`（Record 版、失败保留 previous）。本任务新建同构纯函数。
4. **合法态**：查询成功且某内链为 active/deleted/missing 时现有装饰与 title 不变；外链/非内链不受影响。
5. **勿改**：TipTap 扩展算法、RPC 合同、协作/保存会话、页评/历史面板、globals.css、e2e。

## 目标
1. **纯函数**（新建）：
   - `apps/web/lib/notes/content-link-states-load.ts` + `content-link-states-load.test.ts`：
     - 导出常量 `NOTE_CONTENT_LINK_STATES_LOAD_ERROR_MESSAGE = "内链状态加载失败"`。
     - 导出 `nextContentLinkStatesAfterLoad<T>(input: { previous: Record<string, T> } & ({ ok: true; states: Record<string, T> } | { ok: false; error?: { message?: string } | null })): { states: Record<string, T>; loadError: string | null }`：
       - ok → `{ states, loadError: null }`（成功空 map 合法——正文无失效内链）。
       - 失败 → `{ states: previous, loadError: message?.trim() || NOTE_CONTENT_LINK_STATES_LOAD_ERROR_MESSAGE }`（**同引用保留** previous）。
     - 单测 ≥5：成功替换并清错；失败保留 previous（`toBe`）；从未成功的失败 → 空 map + error；成功空 map；失败时 previous 同引用；可选：error.message 透传 / 空白回退。
2. **接线笔记正文页**（`notes/[id]/page.tsx`）：
   - `contentLinkStatesLoadError: string | null`；无内链清空 states 时一并清 error。
   - 用纯函数裁决 RPC 结果；失败保留 previous；成功同步 map 并清错。
   - 提供重试（如 `contentLinkStatesLoadAttempt` state，或清错后 bump attempt 重跑 effect）。
   - UI：当 `contentLinkStatesLoadError` 时，在编辑器上方（或 LinkedTaskBanner 附近）显示 `role="alert"` + 文案 + 「重试」按钮；**不要**挡编辑器本身。样式用现有 Tailwind / Button，不改 `globals.css`。
3. **勿做**：不改 `internal-link-state.ts` 装饰逻辑（除非为展示失败态所必需——通常不必改）、不改 `get_note_content_link_states` mock/RPC、不改保存/协作/页评计数、高亮引用、e2e；不新增依赖；不做组件渲染测试（只测纯函数）。

## 执行步骤（按顺序）
1. `git checkout master && git pull origin master`（osxkeychain 挂起用 `git -c 'credential.helper=!gh auth git-credential' pull origin master`），确认 HEAD 为 `f30211e` 或更新；`git checkout -b fix/note-content-link-states-load-honesty`。提交只 add 本任务业务文件与本目录 PROGRESS.md。
2. 核对背景 1–5，写入 PROGRESS.md。若已修好则说明并停止。
3. 新建纯函数 + 单测；改 `notes/[id]/page.tsx`。
4. 本地验证（仓库根）：
   - `corepack pnpm -C apps/web exec tsc --noEmit`
   - `corepack pnpm -C apps/web lint`
   - `corepack pnpm -C apps/web exec vitest run`（全量）
   记录退出码与 vitest 通过数（基线 **2161 passed / 2 skipped**，本任务应至少 +5）。不跑 e2e。
5. 提交 → push → `gh pr create` → 等 CI 五项（verify / db-test / e2e-test / sw-e2e / collab-e2e）全绿 → `gh pr merge --squash --delete-branch` → 本地切 master 并 pull。不 force push、不直推 master。合并时 PROGRESS.md 卡住就 stash → 切 master → pop；远端分支没删就 `git push origin --delete <分支>`。
6. **合并后不要开只改 PROGRESS.md 的文档 PR**；最终状态写本地 PROGRESS.md 后**退出进程**。

## 完成定义
- PR 已 squash 合并进 master，本地 master 已同步，进程已退出。
- 内链状态 RPC 失败时不再静默假装「全部正常」；有提示 + 重试；失败保留上次成功 map；成功行为不变；无内链时清空 states 与 error。
- 纯函数 + ≥5 单测；未改勿做清单文件。
- tsc / lint / vitest 全绿；CI 五项全绿。

## 额度/限流
若额度剩约 3% 或遇限流/配额报错：写 HANDOFF.md + PROMPT.md（含已完成/未完成步骤、确切文件与命令）后退出，不要硬撑。
