# 任务：插件 API 与插件页开关写路径不诚实（规划：五狗；执行：Kimi K3Max）

**执行 Agent：Kimi（`kimi-code/k3` + thinking.effort=max，即 K3Max）**。Codex 约到 2026-10-22 前不可用。难度：小（两个 route 文件 + 插件页一个函数）。

仓库 `/Users/k/Documents/ZCode/Organize`，基线 master `a462857`（#446 tags-page-edit-delete-honesty 已由 Kimi K3Max 合并）。只做下面这件事，不要扩大范围。

## 背景
`docs/design/migration-plan.md` 测试矩阵「data & network」：失败可重试、不假装成功、状态配文字。规划方核查 `apps/web/app/api/plugins/route.ts`、`apps/web/app/api/plugins/[id]/route.ts`、`apps/web/app/(main)/plugins/page.tsx`：

1. **属实（请复核）**。四个 handler（GET/POST `/api/plugins`、PATCH/DELETE `/api/plugins/[id]`）出错都是 `NextResponse.json({ error: error.message }, { status: 500 })`——原样泄露数据库报错，且约束/RLS/格式错一律 500。仓库已有统一工具 `serverError`（`@/lib/api/error`，memos 等路由在用），这里没用。
2. **属实（请复核）**。POST、PATCH 的 `await request.json()` 无保护：非法 JSON 直接抛 → 未处理 500。
3. **属实（请复核）**。PATCH：`updateData` 为空（既没 config 也没 enabled）仍发 update；`.single()` 在 0 行（id 不存在/不属于本人）时得到 PGRST116 error → 当 500 返回，应为 404。
4. **属实（请复核）**。DELETE：不带 `.select("id")`，0 行删除（不存在/已删/不属于本人）也返回 `{ success: true }`，假装成功。
5. **属实（请复核）**。插件页 `togglePlugin`：`fetch("/api/plugins")` 后不查 `recordsResponse.ok` 就 `.json()` 再 `.find`——GET 失败时 `records` 是 `{error}` 对象，`records.find` 抛 TypeError，用户看到「records.find is not a function」这类技术报错。

## 目标
1. **最小改动**。建议在 `apps/web/lib/plugin/` 新增小纯函数（如 `api-mutation.ts`），集中「解析请求体 / 判定 PATCH 字段 / 判定写结果 → 状态码+文案」，便于单测；route 只按结果分支。
2. 四个 handler 的数据库错误改用 `serverError(error)`（不泄露 message）。
3. POST / PATCH 请求体非法 JSON → 400 `{ error: "请求格式错误" }`（或同义清晰文案）。
4. PATCH：`config`/`enabled` 都未提供 → 400 `{ error: "没有可更新的字段" }`，不发 update；改用 `.maybeSingle()`（或等价），0 行 → 404 `{ error: "插件不存在或无权限" }`；成功仍返回更新后的行（响应形状不变）。
5. DELETE：加 `.select("id")`，0 行 → 404 `{ error: "插件不存在或已卸载" }`；成功仍 `{ success: true }`。
6. 插件页 `togglePlugin`：GET 非 2xx 或返回不是数组 → 抛「加载插件配置失败，请重试」（中文、可读），不再出现 TypeError 文案；其余逻辑（找不到 record、PATCH 失败、成功 reload）不变。
7. `lib/plugin/bootstrap.ts` 依赖这些路由的响应形状（GET 数组、POST/PATCH 返回行），**保持兼容，不改 bootstrap.ts**。若 mock shim（`lib/mock/api-shim.ts`）有对应 plugins 路由，只在必要时对齐 404 行为并补测；没有就不动。
8. **单测**：新增 `apps/web/lib/plugin/api-mutation.test.ts`（或同名），覆盖：合法/非法 JSON；PATCH 空字段；PATCH 0 行 / 1 行；DELETE 0 行 / 1 行；数据库 error 走通用文案。不新增依赖。
9. **勿做**：不改 schema/RLS/迁移、其它 API 路由、bootstrap.ts、插件运行时/注册表、e2e、`globals.css`；不新增依赖；不重构插件页其它部分。

## 执行步骤（按顺序）
1. `git checkout master && git pull origin master`（osxkeychain 挂起就用 `git -c 'credential.helper=!gh auth git-credential' pull origin master`），确认 HEAD 为 `a462857` 或更新；`git checkout -b fix/plugins-api-honesty`。**提交时只 add 本任务业务文件与本目录 PROGRESS.md**；其它未跟踪 `docs/handoff/*` 及别的目录未提交的 PROGRESS 改动保持不动。切分支或 `gh pr merge` 切回 master 被本地 dirty handoff 卡住：先 `git stash push -m …`（只 stash 已跟踪改动），最后 stash pop；不要在特性分支上产生本地 merge 提交。
2. 核对背景 1–5 是否属实，写入 PROGRESS.md。若已修好则说明并停止。
3. 按「目标」做最小修改 + 单测。
4. 本地验证（仓库根目录）：
   - `corepack pnpm -C apps/web exec tsc --noEmit`
   - `corepack pnpm -C apps/web lint`
   - `corepack pnpm -C apps/web exec vitest run`（全量）
   记录退出码与 vitest 数（基线 **2298 passed / 2 skipped**，新增单测相应 +N）。不在本地跑 e2e。
5. 提交 → push → `gh pr create` → 等 CI 五项（verify / db-test / e2e-test / sw-e2e / collab-e2e）全绿 → `gh pr merge --squash --delete-branch` → 本地切回 master 并 pull；确认远端特性分支已删（未删就 `git push origin --delete <分支>`）。不 force push、不直推 master。每步追加 PROGRESS.md。CI 失败就看日志修复再普通 push；无关 flake 可 `gh run rerun --failed` 一次。
6. **合并后不要再开只改 PROGRESS.md 的文档 PR**：最终状态写本地 PROGRESS.md（保持未提交），然后**退出进程**。

## 完成定义
- PR 已 squash 合并进 master，本地 master 已同步，远端分支已删，进程已退出。
- 插件 API 不再泄露数据库报错；非法 JSON 400、空 PATCH 400、0 行 404；插件页开关在列表加载失败时给可读中文错误。
- bootstrap.ts 行为不变；未改勿做清单文件；tsc / lint / vitest 全绿；CI 五项全绿。

## 额度/限流
若额度剩约 3% 或遇限流/配额报错：写 HANDOFF.md + PROMPT.md（已完成/未完成步骤、确切文件与命令）后退出。
