# 任务：公开分享对话框状态加载失败被伪装成「还没有公开分享链接」（规划：五狗；执行：Kimi K3Max）

**执行 Agent：Kimi（`kimi-code/k3` + thinking.effort=max，即 K3Max）**。Codex 约到 2026-10-22 前不可用。难度：小补丁（一个纯函数 + `ShareDialog` 接线 + 失败 UI 与真空态区分）。

仓库 `/Users/k/Documents/ZCode/Organize`，基线 master `cf30570`（#428 linked-database-list-load-honesty 已由 Kimi K3Max 合并）。只做下面这件事，不要扩大范围。

## 背景
`docs/design/migration-plan.md` 测试矩阵「data & network」：失败可重试、不假装成功、状态配文字。#381–#428 已修完大量列表/对话框/侧栏/设置/编辑器链接库的同类问题。规划方核查发现**卡片级公开分享对话框**仍不诚实：

1. **属实**。`apps/web/components/share/share-dialog.tsx` 打开时 `GET /api/share?resource_type=&resource_id=`（约 60–78 行）：`!res.ok` / `catch` 只 `setError(...)`，**不区分加载失败与「尚无链接」**。`share` 初值/`失败后` 仍为 `null` → 渲染落到约 195–205 行 else 分支文案「这个内容还没有公开分享链接。创建后会生成一个随机链接…」+「创建分享链接」按钮，**把加载失败伪装成真空**（底部虽可能另有红色 error 字，但主空态与创建按钮仍会误导：可能重复创建、或掩盖已有链接未读到）。
2. **属实**。合法空：API 成功且 body 为 `null`（见 `app/api/share/route.ts` GET：`if (!data) return NextResponse.json(null)`）时，现有「还没有公开分享链接」+ 创建按钮是产品语义，**保留**。
3. **属实**。`ResourceShareDialog`（详情页）已有多处 load-honesty（invite / grants / transfer / claimed 等），**本任务不改** `resource-share-dialog.tsx`。本任务只收仍被 `note-card.tsx` / `reading-card.tsx` 使用的轻量 `ShareDialog`。
4. **对照**：`lib/databases/linked-list-load.ts` 的 `resolveLinkedDatabasesLoad`（error / empty / ready）；对话框类 `lib/share/invite-workspaces-load.ts` 的 `nextInviteWorkspacesAfterLoad`（失败保留 previous）。本任务用「previous 快照 + loadError」或等价 `kind` 均可，但须让失败 UI **不要**再走「还没有公开分享链接」主空态。
5. **调用方**：仅改 `share-dialog.tsx`；不要改笔记/阅读卡片其它逻辑、不要改 `/api/share`、不要改公开页 `app/s/[token]`。

## 目标
1. **纯函数（便于单测）**：新建 `apps/web/lib/share/public-link-load.ts`，导出例如：
   - 常量 `SHARE_PUBLIC_LINK_LOAD_ERROR_MESSAGE = "公开分享状态加载失败，请重试"`（或等价中文）；
   - 最小类型 `SharePublicLinkInfo = { token: string; url: string; is_public: boolean }`（与组件内 `ShareInfo` 对齐）；
   - `nextSharePublicLinkAfterLoad({ previous, ok, data }: { previous: SharePublicLinkInfo | null; ok: boolean; data?: SharePublicLinkInfo | null }): { share: SharePublicLinkInfo | null; loadError: string | null }`：
     - `ok === false` → `{ share: previous, loadError: SHARE_PUBLIC_LINK_LOAD_ERROR_MESSAGE }`（忽略 data）；
     - `ok === true` 且 data 有非空 `token` → `{ share: 规范化对象, loadError: null }`；
     - `ok === true` 且 `data == null` 或无 token → `{ share: null, loadError: null }`（合法空）。
   - 同目录新建 `public-link-load.test.ts`，至少覆盖：ok false 保留非空 previous + 常量错误；ok false 且 previous null → share null + 错误；ok true + 完整 data → ready；ok true + null → 空且无错；ok true + 缺 token 的对象 → 空且无错（或按你在 PROGRESS 写明的约定）；ok false 即使传入 data 仍 error 且不采用 data。
2. **调用改动**（仅 `apps/web/components/share/share-dialog.tsx`）：
   - 打开拉取：用纯函数设 `share` / `loadError`；网络 throw 与 `!res.ok` 一律 `ok: false`；成功时仅在 `res.ok` 后解析 JSON（`null` = 合法空）。可用 `shareRef` 保存上次成功快照供 effect 读 previous。
   - **渲染**：
     - `loading` → 维持现有 Spinner；
     - `loadError && !share` → `role="alert"` 错误文案 + outline/sm「重试」按钮（触发重新 GET）；**禁止**显示「还没有公开分享链接」与「创建分享链接」；
     - `share` 有值 → 维持现有链接/复制/撤销 UI；若同时有 `loadError`（刷新失败保留旧链接）则在上方或下方加一行 `role="alert"` + 重试；
     - `!loading && !loadError && !share` → 维持现有「还没有公开分享链接」+ 创建按钮；
   - 创建 / 撤销路径的失败提示可继续用独立 `actionError` 或复用现有 `error` state，**不要**与 `loadError` 混成「假空」；成功创建后清 loadError 并 setShare。
   - **勿做**：不改 `resource-share-dialog.tsx`、不改 `/api/share`、不改 `note-card`/`reading-card` 除必要 import 外的结构、不改 `globals.css`、e2e；不新增依赖；不做组件渲染测试（只测纯函数）。
3. **基线测试**：全量 vitest 基线 **2191 passed / 2 skipped**（#428 后），本任务至少 +5，只能多不能少，不能有失败。

## 执行步骤（按顺序，一步做完再做下一步）
1. `git checkout master && git pull origin master`（osxkeychain 挂起就用 `git -c 'credential.helper=!gh auth git-credential' pull origin master`），确认 HEAD 为 `cf30570` 或更新；`git checkout -b fix/share-public-link-load-honesty`。**提交时只 add 本任务相关业务文件与本 handoff 的 PROGRESS.md**；不要把其它未跟踪的 `docs/handoff/*` 或 stash 外的旧 PROGRESS 塞进业务 PR。
2. 读 `share-dialog.tsx` 的 load / 空态渲染与 `app/api/share/route.ts` GET 的 `null` 语义，逐条核对背景 1–5 是否属实，写进 PROGRESS.md。若与描述不符（例如已被修过），停下写 PROGRESS.md + HANDOFF.md 退出，交给规划方。
3. 按「目标 1–2」做最小修改。
4. 本地验证并把命令与退出码写进 PROGRESS.md（仓库根目录跑）：
   - `corepack pnpm -C apps/web exec tsc --noEmit`
   - `corepack pnpm -C apps/web lint`
   - `corepack pnpm -C apps/web exec vitest run`（记录 passed/skipped）
   - **不要在本地跑 e2e**（会占用 3000 端口上的服务）。
5. 提交 → push → `gh pr create` → 等 CI 五项（verify / db-test / e2e-test / sw-e2e / collab-e2e）全绿 → `gh pr merge --squash --delete-branch`。不 force push、不直推 master。每步追加 PROGRESS.md。CI 失败先看日志判断是否与本改动有关；无关的已知 flake 可 `gh run rerun --failed` 一次。
6. 合并后：删本地特性分支、`git checkout master && git pull` 同步；**不要再开只改 PROGRESS.md 的文档 PR**；最终状态只写本地 PROGRESS.md，然后退出进程。
7. 遇额度/限流/配额报错或额度剩约 3%：写 HANDOFF.md + PROMPT.md 后退出，不要硬撑。

## 完成定义
- PR 已 squash 合并进 master，本地 master 已 pull，特性分支已删。
- `ShareDialog` 请求失败不再显示「还没有公开分享链接」假空态 + 创建按钮：无快照时错误 + 重试；有快照时保留链接 + 行内提示 + 重试；合法空（成功 null）行为不变。
- 纯函数单测覆盖上述分支；tsc/lint/vitest 全绿；CI 五项全绿。

## 额度/限流
额度约 3% 或限流则写 HANDOFF.md + 刷新 PROMPT.md 后退出。Codex 仍不可用至约 2026-10-22。
