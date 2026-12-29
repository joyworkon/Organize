# 任务：设置 › AI 服务加载失败被伪装成「尚未配置」（规划：五狗；执行：Kimi K3Max）

**执行 Agent：Kimi（`kimi-code/k3` + thinking.effort=max，即 K3Max）**。Codex 约到 2026-10-22 前不可用。难度：小补丁（一个纯函数 + `AISettingsSection` 接线 + 失败提示 UI）。

仓库 `/Users/k/Documents/ZCode/Organize`，基线 master `6ee1a3b`（#426 task-linked-content-load-honesty 已由 Kimi K3Max 合并）。只做下面这件事，不要扩大范围。

## 背景
`docs/design/migration-plan.md` 测试矩阵「data & network」：失败可重试、不假装成功、状态配文字。#381–#426 已修完大量列表/对话框/侧栏的同类问题。规划方核查发现**设置页「AI 服务」** `apps/web/components/settings/ai-settings.tsx` 仍不诚实：

1. **属实（首屏加载）**。`useEffect`（约 40–62 行）`fetch("/api/ai/settings")`：失败只 `toast({ title: "AI 设置加载失败", variant: "destructive" })`，**不设 loadError**。`view` 仍是 `EMPTY_VIEW`（`configured: false`）、`form` 仍是空字符串；`loading` 变 false 后直接渲染空白可编辑表单（placeholder「https://api.openai.com/v1」「sk-...」），把加载失败伪装成「用户从未配置过 AI」。toast 会消失，页面上没有常驻错误条 / 重试。
2. **属实（无快照保留）**：失败路径从不保留「上次成功」的 view/form；用户若曾成功加载过，本轮组件重挂载后再失败同样变成空白表单。
3. **合法空**：查询**成功**且 `configured === false` / 字段为空时显示空白表单——产品语义，不要改。
4. **对照**：近期纯函数模式如 `lib/tasks/linked-content-load.ts` 的 `nextLinkedContentAfterLoad`（失败保留 previous + loadError；成功替换并清错）。本任务同构，针对 AI 设置展示态。
5. **保存/清除**：`save` / `clear` 的失败已有 destructive toast，**本任务不改**保存/清除业务与校验；可选：保存成功后的「重新拉取展示态」若失败，可用同一纯函数保留当前 view 并设 loadError（推荐，避免刷新失败又变空白），但**不要**改 PUT/DELETE 请求体或服务端合同。

## 目标
1. **纯函数（便于单测）**：新建 `apps/web/lib/ai/settings-load.ts`（勿改 `lib/ai/server.ts`），导出例如
   - 常量 `AI_SETTINGS_LOAD_ERROR_MESSAGE = "AI 设置加载失败"`（或等价中文，与 toast/UI 一致即可）；
   - 类型可内联最小形状：`{ configured: boolean; base_url: string; text_model: string; transcription_model: string; api_key_masked: string; has_key: boolean }`（与组件 `AISettingsView` 字段对齐，不要从组件文件反向导出）；
   - `nextAiSettingsAfterLoad({ previous, outcome }: { previous: T | null; outcome: { ok: true; view: T } | { ok: false; message?: string } }): { view: T | null; loadError: string | null }`：
     - 成功 → `{ view: outcome.view, loadError: null }`（成功且未配置也是合法 view）；
     - 失败且 `previous !== null` → `{ view: previous, loadError: message trim 非空否则常量 }`（**同引用保留** previous）；
     - 失败且从未成功（`previous === null`）→ `{ view: null, loadError: ... }`（调用方据此不渲染空白可编辑表单，而渲染错误空态）。
   - 同目录新建 `settings-load.test.ts`，至少覆盖：成功替换并清错；失败保留非空 previous（`toBe` 同引用）并透传 message；message 空白回退常量；从未成功的失败 → view null + loadError；成功未配置 view（configured false）→ loadError null。
2. **组件改动**（仅 `apps/web/components/settings/ai-settings.tsx`）：
   - 新增 `loadError: string | null`；用 `lastSuccessRef`（或 state）保存上次成功 `AISettingsView`（及对应 form 的 base_url/text_model/transcription_model；api_key 输入框仍保持空，靠 `has_key` / 掩码展示）。
   - 把首屏加载抽成可重入的 `loadSettings`（或等价）：`setLoading(true)` → fetch → 用纯函数裁决 → 成功则 `setView` / 填 form（api_key 仍为 `""`）/ 清 loadError / 更新 ref；失败则设 loadError、**不要**把 view 冲成 EMPTY_VIEW（有 previous 时保留；无 previous 时 view 可保持 EMPTY_VIEW 但 UI 走错误分支）。在线失败可保留现有 destructive toast（可选；有行内错误时 toast 可省略，二选一写进 PROGRESS）；离线不强制 toast。
   - 渲染（`loading` 之后）：
     - `loadError && lastSuccess === null`（从未成功）→ `role="alert"` 错误提示（文案用常量/loadError）+ outline/sm「重试」（再调 `loadSettings`）；**不要**渲染空白可编辑表单冒充「未配置」。
     - 有成功快照（含「已配置」或「成功确认未配置」）→ 维持现有表单；若同时有 `loadError`（例如保存后刷新失败），在表单上方加行内 `role="alert"` + 重试，**不要**清掉已显示的配置字段。
     - 成功且从未配置 → 维持现有空白表单（合法空）。
   - **勿做**：不改 `/api/ai/settings` 路由与 `lib/ai/server.ts`、不改密钥掩码/SSRF 行为、不改 `invalidateAiAvailability`、不改保存/清除校验规则与请求体、不改设置页其它区块（appearance/restore/notch）、不改 `globals.css`、e2e；不新增依赖；不做组件渲染测试（只测纯函数）。
3. **基线测试**：全量 vitest 基线 **2179 passed / 2 skipped**（#426 后），本任务至少 +5，只能多不能少，不能有失败。

## 执行步骤（按顺序，一步做完再做下一步）
1. `git checkout master && git pull origin master`（osxkeychain 挂起就用 `git -c 'credential.helper=!gh auth git-credential' pull origin master`），确认 HEAD 为 `6ee1a3b` 或更新；`git checkout -b fix/ai-settings-load-honesty`。**提交时只 add 本任务相关业务文件与本 handoff 的 PROGRESS.md**；不要把其它未跟踪的 `docs/handoff/*` 或 stash 外的旧 PROGRESS 塞进业务 PR。
2. 读 `apps/web/components/settings/ai-settings.tsx` 的加载与渲染，逐条核对背景 1–5 是否属实，写进 PROGRESS.md。若与描述不符（例如已被修过），停下写 PROGRESS.md + HANDOFF.md 退出，交给规划方。
3. 按「目标 1–2」做最小修改。
4. 本地验证并把命令与退出码写进 PROGRESS.md（仓库根目录跑）：
   - `corepack pnpm -C apps/web exec tsc --noEmit`
   - `corepack pnpm -C apps/web lint`
   - `corepack pnpm -C apps/web exec vitest run`（全量；记录 passed/skipped）
   - **不要在本地跑 e2e**（会占用 3000 端口上的服务）。
5. 提交（如 `fix(settings): surface AI settings load failures instead of empty form`），只 add 本次改动的代码/测试文件与本目录 PROGRESS.md；push 分支（osxkeychain 挂起就用一次性 `git -c 'credential.helper=!gh auth git-credential' push -u origin HEAD`），`gh pr create`，正文写清问题、改法、测试。
6. 等 CI 五项（verify / db-test / e2e-test / sw-e2e / collab-e2e）全绿后 `gh pr merge --squash --delete-branch`，再 `git checkout master && git pull` 同步。CI 失败先看真实日志修；与改动无关的已知 flake（如 collab-e2e 双浏览器）可 `gh run rerun --failed` 一次并记入 PROGRESS；仍失败就写 HANDOFF 退出。
7. **合并后不要开只改 PROGRESS.md 的文档 PR**；最终状态只写本地 PROGRESS.md，然后退出进程。

## 完成定义
- PR 已 squash 合并进 master，本地 master 已同步，进程已退出。
- 首屏加载失败不再显示空白「未配置」表单；有 `role="alert"` + 重试；失败保留上次成功快照；成功未配置行为不变。
- 纯函数 + ≥5 单测；未改勿做清单文件。
- tsc / lint / vitest 全绿；CI 五项全绿。

## 禁止
不 force push、不直推 master、不改 3000/3200 端口上的服务、不动 .env、不写密钥、不改 DB schema/RLS/RPC、不改 AI API 服务端逻辑、不做其它设置区块、不做跨 tab 并发新建。

## 额度与交接（必须遵守）
官方没有「额度降到 3%」的事件钩子，你要自己保证：
- 每完成上面一个步骤，就把进度追加写到 `docs/handoff/ai-settings-load-honesty-2026-10-18/PROGRESS.md`。
- 若能查到额度，剩余 ≤5% 时准备交接，≤3% 时立即停新工作。
- 一旦遇到额度/限流/配额类报错，立刻停止编码，写 `HANDOFF.md` + 可直接粘贴的 `PROMPT.md`，然后退出。

## 结束汇报（中文）
做了什么、分支/提交/PR 链接、各验证命令结果、是否合并、剩余事项。在日志简要汇报：PR 号、合并提交、vitest 数、CI 结果。
