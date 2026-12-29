# 任务：编辑器「链接已有数据库」列表加载失败被伪装成「还没有可链接的数据库」（规划：五狗；执行：Kimi K3Max）

**执行 Agent：Kimi（`kimi-code/k3` + thinking.effort=max，即 K3Max）**。Codex 约到 2026-10-22 前不可用。难度：小补丁（一个纯函数 + `insertLinkedDatabase` 接线 + toast 文案区分）。

仓库 `/Users/k/Documents/ZCode/Organize`，基线 master `1030ee1`（#427 ai-settings-load-honesty 已由 Kimi K3Max 合并）。只做下面这件事，不要扩大范围。

## 背景
`docs/design/migration-plan.md` 测试矩阵「data & network」：失败可重试、不假装成功、状态配文字。#381–#427 已修完大量列表/对话框/侧栏/设置的同类问题。规划方核查发现**笔记编辑器「链接已有数据库」**仍不诚实：

1. **属实**。`apps/web/components/editor/extensions/database-block-client.ts` 的 `insertLinkedDatabase`（约 123–131 行）：`fetch("/api/databases")` 后 `if (res.ok) databases = await res.json()`，`catch { /* ignore */ }`。网络异常或不 ok → `databases` 保持 `[]` → 统一 `toast({ title: "还没有可链接的数据库，请先创建一个数据库" })`，**把加载失败伪装成用户一个数据库都没有**。
2. **属实**。创建路径 `insertInlineDatabase` / `insertPageDatabase` 失败已用 destructive「创建…失败，请重试」，**不在本任务**；本任务只收「链接已有」列表读取。
3. **合法空**：查询**成功**且返回空数组时，现有「还没有可链接的数据库…」toast 是产品语义，**保留**。
4. **对照**：`lib/favorites/favorite-check.ts` 的 `resolveFavoriteCheck`（失败与真未收藏分开）；列表类纯函数如 `lib/canvas/list-load.ts`。本任务更接近「一次 action 的分类」：失败 toast 与真空 toast 必须不同。
5. **调用方**：`tiptap-editor.tsx` 约 766 行 `void insertLinkedDatabase(...)`——**不要改**编辑器其它 slash/菜单逻辑。

## 目标
1. **纯函数（便于单测）**：新建 `apps/web/lib/databases/linked-list-load.ts`（目录不存在就建；勿改 `app/api/databases/route.ts`），导出例如：
   - 常量 `LINKED_DATABASES_LOAD_ERROR_MESSAGE = "数据库列表加载失败，请重试"`（或等价中文）；
   - 常量 `LINKED_DATABASES_EMPTY_MESSAGE = "还没有可链接的数据库，请先创建一个数据库"`（与现有 toast 文案对齐，便于单测与调用方共用）；
   - 最小类型：`{ id: string; title: string }`（与现有 `databases` 局部类型对齐即可）；
   - `resolveLinkedDatabasesLoad(input: { ok: boolean; databases?: T[] | null }): { kind: "ready"; databases: T[] } | { kind: "empty" } | { kind: "error"; message: string }`：
     - `ok === false` → `{ kind: "error", message: LINKED_DATABASES_LOAD_ERROR_MESSAGE }`（忽略 databases）；
     - `ok === true` 且 `(databases ?? []).length === 0` → `{ kind: "empty" }`；
     - `ok === true` 且非空 → `{ kind: "ready", databases: databases! }`（或 `databases ?? []` 在非空分支）。
   - 同目录新建 `linked-list-load.test.ts`，至少覆盖：ok false → error + 常量文案；ok true 空数组 → empty；ok true 非空 → ready 且同内容；ok true 且 `databases: null/undefined` → empty；ok false 即使传入非空 databases 仍 error。
2. **调用改动**（仅 `apps/web/components/editor/extensions/database-block-client.ts` 的 `insertLinkedDatabase`）：
   - fetch 后：`const outcome = resolveLinkedDatabasesLoad({ ok: res.ok, databases: res.ok ? await res.json() : null })`（注意：仅在 `res.ok` 时读 body；网络 throw 走 catch → 当作 `ok: false`）。
   - `kind === "error"` → `toast({ title: outcome.message 或常量, variant: "destructive" })` 后 return；
   - `kind === "empty"` → `toast({ title: LINKED_DATABASES_EMPTY_MESSAGE })` 后 return（与现文案一致，可不加 variant）；
   - `kind === "ready"` → 维持现有 `showPrompt` 选序号并插入 `databaseBlock` 逻辑。
   - **勿做**：不改 `insertInlineDatabase` / `insertPageDatabase`、不改 `/api/databases`、不改 `database-block.tsx` / `table-view` 行内加载、不改 `tiptap-editor.tsx` 菜单、不改 `globals.css`、e2e；不新增依赖；不做组件渲染测试（只测纯函数）。
3. **基线测试**：全量 vitest 基线 **2185 passed / 2 skipped**（#427 后），本任务至少 +5，只能多不能少，不能有失败。

## 执行步骤（按顺序，一步做完再做下一步）
1. `git checkout master && git pull origin master`（osxkeychain 挂起就用 `git -c 'credential.helper=!gh auth git-credential' pull origin master`），确认 HEAD 为 `1030ee1` 或更新；`git checkout -b fix/linked-database-list-load-honesty`。**提交时只 add 本任务相关业务文件与本 handoff 的 PROGRESS.md**；不要把其它未跟踪的 `docs/handoff/*` 或 stash 外的旧 PROGRESS 塞进业务 PR。
2. 读 `database-block-client.ts` 的 `insertLinkedDatabase`，逐条核对背景 1–5 是否属实，写进 PROGRESS.md。若与描述不符（例如已被修过），停下写 PROGRESS.md + HANDOFF.md 退出，交给规划方。
3. 按「目标 1–2」做最小修改。
4. 本地验证并把命令与退出码写进 PROGRESS.md（仓库根目录跑）：
   - `corepack pnpm -C apps/web exec tsc --noEmit`
   - `corepack pnpm -C apps/web lint`
   - `corepack pnpm -C apps/web exec vitest run`（全量；记录 passed/skipped）
   - **不要在本地跑 e2e**（会占用 3000 端口上的服务）。
5. 提交（如 `fix(editor): surface linked-database list load failures instead of empty toast`），只 add 本次改动的代码/测试文件与本目录 PROGRESS.md；push 分支（osxkeychain 挂起就用一次性 `git -c 'credential.helper=!gh auth git-credential' push -u origin HEAD`），`gh pr create`，正文写清问题、改法、测试。
6. 等 CI 五项（verify / db-test / e2e-test / sw-e2e / collab-e2e）全绿后 `gh pr merge --squash --delete-branch`，再 `git checkout master && git pull` 同步。CI 失败先看真实日志修；与改动无关的已知 flake（如 collab-e2e 双浏览器）可 `gh run rerun --failed` 一次并记入 PROGRESS；仍失败就写 HANDOFF 退出。
7. **合并后不要开只改 PROGRESS.md 的文档 PR**；最终状态只写本地 PROGRESS.md，然后退出进程。

## 完成定义
- PR 已 squash 合并进 master，本地 master 已同步，进程已退出。
- `insertLinkedDatabase`：列表加载失败 → destructive「数据库列表加载失败，请重试」；成功空列表 → 原「还没有可链接的数据库…」；成功非空 → 照常选库插入。
- 纯函数 + ≥5 单测；未改勿做清单文件。
- tsc / lint / vitest 全绿；CI 五项全绿。

## 禁止
不 force push、不直推 master、不改 3000/3200 端口上的服务、不动 .env、不写密钥、不改 DB schema/RLS/RPC、不改 databases API 服务端、不做其它编辑器块、不做跨 tab 并发新建。

## 额度与交接（必须遵守）
官方没有「额度降到 3%」的事件钩子，你要自己保证：
- 每完成上面一个步骤，就把进度追加写到 `docs/handoff/linked-database-list-load-honesty-2026-10-18/PROGRESS.md`。
- 若能查到额度，剩余 ≤5% 时准备交接，≤3% 时立即停新工作。
- 一旦遇到额度/限流/配额类报错，立刻停止编码，写 `HANDOFF.md` + 可直接粘贴的 `PROMPT.md`，然后退出。

## 结束汇报（中文）
做了什么、分支/提交/PR 链接、各验证命令结果、是否合并、剩余事项。在日志简要汇报：PR 号、合并提交、vitest 数、CI 结果。
