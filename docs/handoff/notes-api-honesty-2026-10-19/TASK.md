# 任务：笔记 CRUD API 写/读路径不诚实（规划：五狗；执行：Kimi K3Max）

**执行 Agent：Kimi（`kimi-code/k3` + thinking.effort=max，即 K3Max）**。Codex 约到 2026-10-22 前不可用。难度：小（两个 route 文件 + 可选 mock 对齐）。

仓库 `/Users/k/Documents/ZCode/Organize`，基线 master `b9e22de`（#449 canvas-patch-cas-honesty 已由 Kimi K3Max 合并）。只做下面这件事，不要扩大范围。

## 背景
`docs/design/migration-plan.md` 测试矩阵「data & network」：失败可重试、不假装成功、状态配文字。规划方核查 `apps/web/app/api/notes/route.ts`、`apps/web/app/api/notes/[id]/route.ts`：

1. **属实（请复核）**。GET `/api/notes`、POST `/api/notes`、PATCH `/api/notes/[id]` 数据库出错都是 `NextResponse.json({ error: error.message }, { status: 500 })`——原样泄露数据库报错。仓库已有 `serverError`（`@/lib/api/error`）。DELETE 已用通用文案（可保留），但见第 5 条。
2. **属实（请复核）**。POST、PATCH 的 `await request.json()` 无保护：非法 JSON 直接抛 → 未处理 500。
3. **属实（请复核）**。PATCH：`updateData` 为空（body 无可识别字段）仍发 `.update({})` + `.single()`；id 不存在/不属于本人时 PGRST116 → 当 500 返回 message，应为 404。
4. **属实（请复核）**。GET `/api/notes/[id]`：任意 `error` 一律 404「笔记不存在」，把真实 DB 故障伪装成「不存在」。
5. **属实（请复核）**。DELETE：`mutate_trash` 成功但 `affected === 0`（不存在/已删/不属于本人）仍返回 `{ success: true, affected: 0 }`，假装成功。

说明：日常新建/软删多数走浏览器端 Supabase + `mutate_trash`（见 `lib/notes/create-note.ts`、notes 列表页），但 **POST `/api/notes` 仍被** `components/editor/extensions/database-block-client.ts` **调用**；PATCH/GET/DELETE 路由对外暴露，必须诚实。不要改客户端 RLS 直写路径。

## 目标
1. **最小改动**。建议在 `apps/web/lib/notes/` 新增小纯函数（如 `api-mutation.ts`），集中「解析请求体 / 判定 PATCH 可更新字段是否为空 / 判定写结果与 DELETE affected → 状态码+文案」，便于单测；route 只按结果分支。可复用/对照 `lib/plugin/api-mutation.ts`、`lib/canvas/api-mutation.ts` 的风格，但不要改那些文件。
2. GET 列表、POST、PATCH 的数据库错误改用 `serverError(error)`（不泄露 message）。GET `[id]`：无行/PGRST116 → 仍 404「笔记不存在」；其它 error → `serverError`。
3. POST / PATCH 请求体非法 JSON → 400 `{ error: "请求格式错误" }`。
4. PATCH：没有任何可写入字段（`updateData` 为空）→ 400 `{ error: "没有可更新的字段" }`，不发 update、不递增 `content_revision`。有字段时保持现有语义（含 parent 循环校验、`content_revision` 自增）。0 行 / PGRST116 → 404 `{ error: "笔记不存在或无权限" }`（或同义）；成功仍返回更新后的行（形状不变）。
5. DELETE：`affected === 0` → 404 `{ error: "笔记不存在或已删除" }`；`affected > 0` 仍 `{ success: true, affected }`；RPC `error` 继续用通用文案（可用 `serverError` 或保持现有 `TRASH_MUTATION_FAILED`，二选一写清并单测）。
6. POST：非法 JSON → 400；成功仍 201 + 行。现有空标题合法、默认 content doc 等语义**不变**。主键冲突（若指定 id）走 `serverError` → 409「数据已存在」。
7. **核对调用方**：`rg "/api/notes"`（排除 versions/comments/suggestions/tags/move-block/auto-group）确认新 400/404 不破坏正常流程；`database-block-client.ts` 创建子笔记若已检查 `ok` 则通常无需改客户端。只在确有必要时做最小调整并补测。
8. mock shim：若 `lib/mock/api-shim.ts`（或相关）有 `/api/notes` GET/POST 或 `/api/notes/:id` PATCH/DELETE handler，对齐非法 JSON / 空 PATCH / DELETE 0 行 / 错误不泄露；没有对应 handler 就不动 shim。更新受影响断言并补测。
9. **单测**：新增纯函数单测（合法/非法 JSON；空 PATCH；PATCH/DELETE 0 行与 1 行；GET 不存在 vs 其它错误分类）。不新增依赖。
10. **勿做**：不改 schema/RLS/迁移、`create-note.ts` / 离线队列 / 编辑器保存会话、`notes/[id]/tags|comments|suggestions|versions|move-block`、`auto-group`、其它 API、e2e、`globals.css`；不新增依赖。

## 执行步骤（按顺序）
1. `git checkout master && git pull origin master`（osxkeychain 挂起就用 `git -c 'credential.helper=!gh auth git-credential' pull origin master`），确认 HEAD 为 `b9e22de` 或更新；`git checkout -b fix/notes-api-honesty`。**提交时只 add 本任务业务文件与本目录 PROGRESS.md**；其它未跟踪 `docs/handoff/*` 及别的目录未提交的 PROGRESS 改动保持不动。切分支或 `gh pr merge` 切回 master 被本地 dirty handoff 卡住：先 `git stash push -m …`（只 stash 已跟踪改动），最后 stash pop；不要在特性分支上产生本地 merge 提交。
2. 核对背景 1–5 是否属实，写入 PROGRESS.md。若已修好则说明并停止。
3. 按「目标」做最小修改 + 单测。
4. 本地验证（仓库根目录）：
   - `corepack pnpm -C apps/web exec tsc --noEmit`
   - `corepack pnpm -C apps/web lint`
   - `corepack pnpm -C apps/web exec vitest run`（全量）
   记录退出码与 vitest 数（基线 **2363 passed / 2 skipped**，新增单测相应 +N）。不在本地跑 e2e。
5. 提交 → push → `gh pr create` → 等 CI 五项（verify / db-test / e2e-test / sw-e2e / collab-e2e）全绿 → `gh pr merge --squash --delete-branch` → 本地切回 master 并 pull；确认远端特性分支已删（未删就 `git push origin --delete <分支>`）。不 force push、不直推 master。每步追加 PROGRESS.md（**PR 开出后不要再为 PROGRESS.md 单独推提交，免得重跑 CI**）。CI 失败就看日志修复再普通 push；无关 flake 可 `gh run rerun --failed` 一次。
6. **合并后不要再开只改 PROGRESS.md 的文档 PR**：最终状态写本地 PROGRESS.md（保持未提交），然后**退出进程**。

## 完成定义
- PR 已 squash 合并进 master，本地 master 已同步，远端分支已删，进程已退出。
- 笔记 CRUD API 不再泄露数据库报错；非法 JSON / 空 PATCH → 400；PATCH/GET/DELETE 0 行诚实 404；正常创建子笔记（database-block）与既有语义不受影响。
- tsc / lint / vitest 全绿；CI 五项全绿。

## 额度/限流
若额度剩约 3% 或遇限流/配额报错：写 HANDOFF.md + PROMPT.md（已完成/未完成步骤、确切文件与命令）后退出。

## 后续候选（给规划方，本任务不做）
- `notes/[id]/tags` API 仍泄露 `tagErr.message`
- `notes/[id]/comments` / `suggestions` / `move-block` API 仍泄露 `error.message`
- `databases` / `databases/[id]` / rows API 的 `error.message` + 非法 JSON 静默 `{}`
