# 任务：任务「关联内容」加载失败被伪装成「引用已失效」（规划：五狗；执行：Kimi K3Max）

**执行 Agent：Kimi（`kimi-code/k3` + thinking.effort=max，即 K3Max）**。Codex 约到 2026-10-22 前不可用。难度：小补丁（一个纯函数 + `task-linked-content.tsx` 接线 + 失败提示/重试）。

仓库 `/Users/k/Documents/ZCode/Organize`，基线 master `9e2035e`（#425 reading-note-lookup-load-honesty 已由 Kimi K3Max 合并）。只做下面这件事，不要扩大范围。

## 背景
`docs/design/migration-plan.md` 测试矩阵「data & network」：失败可重试、不假装成功、状态配文字。高亮引用态 `#423`、笔记内链 `#424`、读书笔记查找 `#425` 等已诚实化；**任务详情/侧栏详情的「关联内容」块仍把查询/RPC 失败伪装成「关联阅读/笔记引用已失效」**。

规划方核查（基线 `9e2035e`）：

1. **属实（四路查询全部丢 error）**。`apps/web/components/tasks/task-linked-content.tsx` `loadLinks`（约 26–57 行）：`Promise.all` 拉 `get_linked_content_states` RPC、可选 `reading_items` / `notes` / `highlights`，**从不读各路 `error`**。
2. **属实（假「引用已失效」）**。约 60–75 行：失败时 `reference`/`data` 皆空 → `state: reference?.reading_state || (readingResult.data ? "active" : "missing")` 落到 **`"missing"`** → UI 约 97–102 行显示「关联阅读引用已失效」/「关联笔记引用已失效」。网络/服务失败与真·引用失效无法区分。
3. **属实（无 loadError / 无重试）**。全文件无失败态、无重试入口；首屏失败直接写成 missing，刷新失败还会冲掉上次成功的标题/状态。
4. **对照**：`apps/web/lib/reading/highlight-references-load.ts` 的 `nextHighlightReferencesAfterLoad`（失败保留 previous + loadError）。本任务新建同构纯函数（一对 `reading`/`note` 目标）。
5. **合法态**：查询**成功**且 state 为 active/deleted/missing 时现有链接/虚线徽章文案不变；任务无 `reading_item_id` 且无 `note_id` 时组件仍 `return null`。
6. **调用点**：`task-inline-detail.tsx`、`tasks/[id]/page.tsx` 仅渲染 `<TaskLinkedContent task={task} />`——本任务只改 `task-linked-content.tsx`（+ 新 lib），不改父组件 props（除非为测试需要，但不要做组件渲染测试）。
7. **勿改**：任务主加载 / repository / checklist / hierarchy / reminders / attachments、RPC 语义、`ReferenceState` 类型定义、globals.css、e2e；不新增依赖；不做组件渲染测试。

## 目标
1. **纯函数**（新建）：
   - `apps/web/lib/tasks/linked-content-load.ts` + `linked-content-load.test.ts`：
     - 导出常量 `TASK_LINKED_CONTENT_LOAD_ERROR_MESSAGE = "关联内容加载失败"`。
     - 导出类型可自定，建议：
       ```ts
       type LinkedTargetSnapshot = {
         reading: { id: string; title: string | null; state: ReferenceState; highlightId?: string | null } | null;
         note: { id: string; title: string | null; state: ReferenceState } | null;
       };
       nextLinkedContentAfterLoad(input: { previous: LinkedTargetSnapshot } & (
         | { ok: true; current: LinkedTargetSnapshot }
         | { ok: false; error?: { message?: string } | null }
       )): { current: LinkedTargetSnapshot; loadError: string | null }
       ```
       - ok → `{ current, loadError: null }`（成功两侧皆 null 合法——任务本无关联）。
       - 失败 → `{ current: previous, loadError: message?.trim() || TASK_LINKED_CONTENT_LOAD_ERROR_MESSAGE }`（**同引用保留** previous）。
     - 可选小 helper：`linkedContentLoadFailed(...errors)` 或「任一已发请求带 error 即失败」，避免组件散落判断。
     - 单测 ≥5：成功替换并清错；失败保留 previous（`toBe`）；从未成功的失败 → 两侧 null + error；成功空快照；失败时 previous 同引用；可选：error.message 透传 / 空白回退。
2. **接线 `task-linked-content.tsx`**：
   - `loadError: string | null`；`loadAttempt`（或等价）触发重试；用 ref 或 state 保留上次成功的 `reading`/`note` 快照。
   - `loadLinks`：检查已发请求的 `error`（RPC 总是发；reading/note/highlight 仅在对应 id 存在时发）。**任一 error → 走纯函数失败分支**，禁止再写成 `"missing"`。全部成功才按现有逻辑组装 `current` 再走 ok 分支。
   - 切 `task.id` / `task.reading_item_id` / `task.note_id` 时：先清空 reading/note/loadError（或重置为与新 id 匹配的空快照），避免串上一个任务的关联。
   - UI：
     - `loadError` 时在「关联内容」标题旁/下方 `role="alert"` + 文案 + 「重试」；**不要**在失败路径显示「关联…引用已失效」。
     - 失败且仍有上次成功快照：保留链接/徽章展示 + 行内 alert。
     - 失败且无快照：只显示 alert + 重试（可比「正在检查关联…」优先）。
     - 无错加载中：可继续「正在检查关联…」。
     - 成功 missing/deleted/active：文案与链接行为不变。
   - 样式用现有 Tailwind / Button，不改 `globals.css`。
3. **勿做**：不改父页面、不改其它任务子面板、不改 RPC/schema、e2e；不新增依赖；不做组件渲染测试（只测纯函数）。

## 执行步骤（按顺序）
1. `git checkout master && git pull origin master`（osxkeychain 挂起用 `git -c 'credential.helper=!gh auth git-credential' pull origin master`），确认 HEAD 为 `9e2035e` 或更新；`git checkout -b fix/task-linked-content-load-honesty`。提交只 add 本任务业务文件与本目录 PROGRESS.md。
2. 核对背景 1–7，写入 PROGRESS.md。若已修好则说明并停止。
3. 新建纯函数 + 单测；改 `task-linked-content.tsx`。
4. 本地验证（仓库根）：
   - `corepack pnpm -C apps/web exec tsc --noEmit`
   - `corepack pnpm -C apps/web lint`
   - `corepack pnpm -C apps/web exec vitest run`（全量）
   记录退出码与 vitest 通过数（基线 **2173 passed / 2 skipped**，本任务应至少 +5）。不跑 e2e。
5. 提交 → push → `gh pr create` → 等 CI 五项（verify / db-test / e2e-test / sw-e2e / collab-e2e）全绿 → `gh pr merge --squash --delete-branch` → 本地切 master 并 pull。不 force push、不直推 master。合并时 PROGRESS.md 卡住就 stash → 切 master → pop；远端分支没删就 `git push origin --delete <分支>`。
6. **合并后不要开只改 PROGRESS.md 的文档 PR**；最终状态写本地 PROGRESS.md 后**退出进程**。

## 完成定义
- PR 已 squash 合并进 master，本地 master 已同步，进程已退出。
- 关联内容查询/RPC 失败时不再伪装成「引用已失效」；有提示 + 重试；失败保留上次成功快照；切任务不串快照；成功行为不变。
- 纯函数 + ≥5 单测；未改勿做清单文件。
- tsc / lint / vitest 全绿；CI 五项全绿。

## 额度/限流
若额度剩约 3% 或遇限流/配额报错：写 HANDOFF.md + PROMPT.md（含已完成/未完成步骤、确切文件与命令）后退出，不要硬撑。
