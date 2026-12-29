# 任务：编辑建议对话框加载失败被静默吞掉（规划：五狗；执行：Kimi K3Max）

**执行 Agent：Kimi（`kimi-code/k3` + thinking.effort=max，即 K3Max）**。Codex 约到 2026-10-22 前不可用。难度：小（单文件一个对话框的加载诚实性）。

仓库 `/Users/k/Documents/ZCode/Organize`，基线 master `45b9731`（#439 editor-dialog-comment-suggestion-mutation-honesty 已由 Kimi K3Max 合并）。只做下面这件事，不要扩大范围。

## 背景
`docs/design/migration-plan.md` 测试矩阵「data & network」：失败可重试、不假装成功、状态配文字。#439 修好了 `editor-dialogs.tsx` 评论/建议对话框的写路径；规划方核查发现 `SuggestionDialog` 的**加载路径**仍不诚实：

1. **属实（请复核）**。`apps/web/components/editor/editor-dialogs.tsx` 里 `SuggestionDialog.reload`（约 276–280 行）：
   ```ts
   const response = await fetch(`/api/notes/${noteId}/suggestions?blockId=...`);
   if (response.ok) setSuggestions(await response.json());
   ```
   `!response.ok` 时零反馈，列表空白像「还没有建议」；无 try/catch，网络异常经 `useEffect(() => { void reload(); })` 变成未处理 rejection；也没有加载中状态、没有重试入口。
2. **对照（已诚实，照抄模式）**：同文件 `CommentDialog`（约 157–190 行）用 `lastSuccessRef` + `nextBlockCommentsAfterLoad`（`apps/web/lib/editor/block-comments-load.ts`）+ `loading` / `loadError` 状态，`loadThreads()` 包 `reload().catch(() => undefined).finally(...)`，并渲染 `{loadError && <div className="editor-dialog-error" role="alert">…<button onClick={() => void loadThreads()}>重试</button></div>}`；空态只在 `!loading && !loadError` 时显示。
3. `decide`/`create` 成功后调用 `reload()`（`decide` 里是 `await reload().catch(() => undefined)`，`create` 里是 `else await reload()`）——改造后 reload 失败应归入 loadError，不应再让 `create` 显示「网络异常，建议保存失败」这种误导文案（建议其实已保存）。

## 目标
1. **最小改动** `SuggestionDialog`：
   - 新增 `loading`（初始 true）、`loadError`、`lastSuccessRef`。
   - `reload`：try/catch；`!ok`（`response.json().catch(() => null)` 兜底读 `data?.error`）或网络异常时：保留上一次成功的列表（不清空），设置 `loadError`（如「编辑建议加载失败」/ 服务端 message），然后 rethrow（与 CommentDialog 一致）或返回失败标志——二选一，但调用方都不得产生未处理 rejection。
   - 新增 `loadSuggestions()`（同 `loadThreads` 语义），`useEffect` 改用它；渲染 `loadError` + 「重试」按钮（复用 `editor-dialog-error` + `role="alert"`），加载中显示与 CommentDialog 同风格的加载提示（如有现成写法就照抄；没有就简单一行文字），列表为空且 `!loading && !loadError` 时才显示「还没有编辑建议」之类空态（若当前无空态可加一个简短空态，也可不加——不要求）。
   - `create` 成功后 `await reload().catch(() => undefined)`，保证 reload 失败不走 create 的 catch 文案。`decide` 已是 `.catch(() => undefined)`，保持。
2. **复用**：优先直接复用 `nextBlockCommentsAfterLoad`（它是泛型 `<T>`，若语义合适就用；若名字/文案绑定评论，就新建 `apps/web/lib/editor/block-suggestions-load.ts` 同形纯函数 + 同名 `.test.ts` 3–5 个用例）。不要改 `block-comments-load.ts` 的现有行为与文案。
3. **勿做**：不改 CommentDialog、MoveBlock 等其它对话框；不改 `decide`/`create` 的写失败文案与逻辑（#439 刚修好）；不改 `/api/notes/*/suggestions` 路由；不改 `note-page-comments*`；不改 schema/RLS、e2e、`globals.css`；不新增依赖；不重构对话框结构。

## 执行步骤（按顺序）
1. `git checkout master && git pull origin master`（osxkeychain 挂起就用 `git -c 'credential.helper=!gh auth git-credential' pull origin master`），确认 HEAD 为 `45b9731` 或更新；`git checkout -b fix/editor-suggestion-dialog-load-honesty`。**提交时只 add 本任务业务文件与本目录 PROGRESS.md**；其它未跟踪 `docs/handoff/*` 及别的目录未提交的 PROGRESS 改动保持不动。切分支或 `gh pr merge` 切回 master 被本地 dirty handoff 卡住：先 `git stash push -m …`（只 stash 已跟踪改动），最后 stash pop；不要在特性分支上产生本地 merge 提交。
2. 核对背景 1–3 是否属实，写入 PROGRESS.md。若已修好则说明并停止。
3. 按「目标」做最小修改（+ 单测，如新建纯函数）。
4. 本地验证（仓库根目录）：
   - `corepack pnpm -C apps/web exec tsc --noEmit`
   - `corepack pnpm -C apps/web lint`
   - `corepack pnpm -C apps/web exec vitest run`（全量）
   记录退出码与 vitest 数（基线 **2242 passed / 2 skipped**；若新增单测则相应 +N）。不在本地跑 e2e。
5. 提交 → push → `gh pr create` → 等 CI 五项（verify / db-test / e2e-test / sw-e2e / collab-e2e）全绿 → `gh pr merge --squash --delete-branch` → 本地切回 master 并 pull；确认远端特性分支已删。不 force push、不直推 master。每步追加 PROGRESS.md。CI 失败就看日志修复再普通 push；无关 flake 可 `gh run rerun --failed` 一次。
6. **合并后不要再开只改 PROGRESS.md 的文档 PR**：最终状态写本地 PROGRESS.md（保持未提交），然后**退出进程**。

## 完成定义
- PR 已 squash 合并进 master，本地 master 已同步，远端分支已删，进程已退出。
- 编辑建议对话框加载失败（!ok / 网络异常）有可见错误文字 + 重试，保留上次成功列表，不再静默、不再产生未处理 rejection；建议保存成功但刷新失败时不再误报「建议保存失败」。
- 未改勿做清单文件；tsc / lint / vitest 全绿；CI 五项全绿。

## 额度/限流
若额度剩约 3% 或遇限流/配额报错：写 HANDOFF.md + PROMPT.md（已完成/未完成步骤、确切文件与命令）后退出。
