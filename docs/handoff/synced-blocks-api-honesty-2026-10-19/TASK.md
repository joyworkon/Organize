# 任务：同步区块 API 写路径不诚实（规划：五狗；执行：Kimi K3Max）

**执行 Agent：Kimi（`kimi-code/k3` + thinking.effort=max，即 K3Max）**。Codex 约到 2026-10-22 前不可用。难度：小（两个 route 文件 + mock shim 对齐）。

仓库 `/Users/k/Documents/ZCode/Organize`，基线 master `0340d58`（#447 plugins-api-honesty 已由 Kimi K3Max 合并）。只做下面这件事，不要扩大范围。

## 背景
`docs/design/migration-plan.md` 测试矩阵「data & network」：失败可重试、不假装成功、状态配文字。规划方核查 `apps/web/app/api/synced-blocks/route.ts`、`apps/web/app/api/synced-blocks/[id]/route.ts`：

1. **属实（请复核）**。GET / POST / PATCH / DELETE 数据库或 RPC 出错都是 `NextResponse.json({ error: error.message }, { status: 500 })`——原样泄露数据库报错；POST 指定 id 主键冲突（23505）也当 500。仓库已有 `serverError`（`@/lib/api/error`，plugins / memos 等路由在用）。
2. **属实（请复核，最要紧）**。PATCH：`await request.json().catch(() => ({}))` + `Array.isArray(body.content) ? body.content : []`——请求体是非法 JSON 或 `content` 不是数组时，会把同步区块**静默覆盖成空内容**并递增 revision、返回 200。这是数据丢失并假装成功。
3. **属实（请复核）**。POST：非法 JSON 或 `content` 非数组时静默创建空区块并 201；`id` 给了非字符串也被静默忽略。
4. **属实（请复核）**。DELETE：不带 `.select("id")`，0 行删除（不存在/已删/不属于本人）也返回 `{ ok: true }`。

## 目标
1. **最小改动**。建议在 `apps/web/lib/synced-block/`（或现有最贴近的目录，先 `rg` 看有没有同步区块的 lib 目录）新增小纯函数（如 `api-mutation.ts`），集中「解析请求体 / 校验 content / 判定 DELETE 结果 → 状态码+文案」，便于单测；route 只按结果分支。
2. 四个 handler 的数据库/RPC 错误改用 `serverError(error)`（不泄露 message；POST 主键冲突自然走 23505 → 409「数据已存在」）。
3. POST / PATCH 请求体非法 JSON → 400 `{ error: "请求格式错误" }`。
4. PATCH：`content` 缺失或不是数组 → 400 `{ error: "同步区块内容格式错误" }`（或同义清晰文案），**不调用 RPC、不覆盖内容**。`expected_revision` 现有语义（缺省兜底覆盖、非整数当 null）不变；200 / 409 / 404 的响应形状不变。
5. POST：`content` 提供了但不是数组 → 400（同上文案）；**未提供 content 时是否允许创建空区块**：先 `rg` 全部调用方（`components/editor/extensions/synced-block-client.ts` 等）确认都传数组，再决定——若调用方总传数组，未提供也按 400；把结论写进 PROGRESS.md。`id` 提供了但不是非空字符串 → 400。成功仍 201 + 行（形状不变）。
6. DELETE：加 `.select("id")`，0 行 → 404 `{ error: "同步区块不存在或已删除" }`；成功仍 `{ ok: true }`。
7. **核对客户端**：`rg "synced-blocks"` 找出所有 fetch 调用方，确认新 400/404 不会让正常流程报错（例如删除已不存在的区块时客户端若把 404 当失败要不要容忍——只在确有必要时做最小调整并补测，否则只在 PROGRESS.md 说明）。
8. mock shim（`lib/mock/api-shim.ts` 同步区块 handler）对齐：PATCH 非数组 content → 400；DELETE 0 行 → 404；POST 重复 id 改为 409「数据已存在」与真实路由一致；更新 `lib/mock/api-shim.test.ts` 中受影响断言并补测。
9. **单测**：新增纯函数单测（合法/非法 JSON；content 缺失/非数组/数组；id 非字符串；DELETE 0 行/1 行）。不新增依赖。
10. **勿做**：不改 schema/RLS/迁移（含 `synced_block_patch` RPC）、编辑器扩展的同步逻辑（除第 7 条确有必要的最小调整）、其它 API 路由、e2e、`globals.css`；不新增依赖。

## 执行步骤（按顺序）
1. `git checkout master && git pull origin master`（osxkeychain 挂起就用 `git -c 'credential.helper=!gh auth git-credential' pull origin master`），确认 HEAD 为 `0340d58` 或更新；`git checkout -b fix/synced-blocks-api-honesty`。**提交时只 add 本任务业务文件与本目录 PROGRESS.md**；其它未跟踪 `docs/handoff/*` 及别的目录未提交的 PROGRESS 改动保持不动。切分支或 `gh pr merge` 切回 master 被本地 dirty handoff 卡住：先 `git stash push -m …`（只 stash 已跟踪改动），最后 stash pop；不要在特性分支上产生本地 merge 提交。
2. 核对背景 1–4 是否属实，写入 PROGRESS.md。若已修好则说明并停止。
3. 按「目标」做最小修改 + 单测。
4. 本地验证（仓库根目录）：
   - `corepack pnpm -C apps/web exec tsc --noEmit`
   - `corepack pnpm -C apps/web lint`
   - `corepack pnpm -C apps/web exec vitest run`（全量）
   记录退出码与 vitest 数（基线 **2319 passed / 2 skipped**，新增单测相应 +N）。不在本地跑 e2e。
5. 提交 → push → `gh pr create` → 等 CI 五项（verify / db-test / e2e-test / sw-e2e / collab-e2e）全绿 → `gh pr merge --squash --delete-branch` → 本地切回 master 并 pull；确认远端特性分支已删（未删就 `git push origin --delete <分支>`）。不 force push、不直推 master。每步追加 PROGRESS.md（**PR 开出后不要再为 PROGRESS.md 单独推提交，免得重跑 CI**）。CI 失败就看日志修复再普通 push；无关 flake 可 `gh run rerun --failed` 一次。e2e `synced-block.spec.ts` 若因新 400/404 失败，先查是不是客户端真依赖旧行为。
6. **合并后不要再开只改 PROGRESS.md 的文档 PR**：最终状态写本地 PROGRESS.md（保持未提交），然后**退出进程**。

## 完成定义
- PR 已 squash 合并进 master，本地 master 已同步，远端分支已删，进程已退出。
- 同步区块 API 不再泄露数据库报错；非法 JSON / 非数组 content 不再静默清空或创建空区块（400）；DELETE 0 行 404；主键冲突 409。
- 正常同步区块创建/编辑/删除流程不受影响；tsc / lint / vitest 全绿；CI 五项全绿。

## 额度/限流
若额度剩约 3% 或遇限流/配额报错：写 HANDOFF.md + PROMPT.md（已完成/未完成步骤、确切文件与命令）后退出。
