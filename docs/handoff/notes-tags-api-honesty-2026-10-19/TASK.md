# 任务：笔记标签 API 写路径不诚实（规划：五狗；执行：Kimi K3Max）

**执行 Agent：Kimi（`kimi-code/k3` + thinking.effort=max，即 K3Max）**。Codex 约到 2026-10-22 前不可用。难度：小（一个 route 文件）。

仓库 `/Users/k/Documents/ZCode/Organize`，基线 master `3ae3135`（#450 notes-api-honesty 已由 Kimi K3Max 合并）。只做下面这件事，不要扩大范围。

## 背景
`docs/design/migration-plan.md` 测试矩阵「data & network」：失败可重试、不假装成功。规划方核查 `apps/web/app/api/notes/[id]/tags/route.ts`：

1. **属实（请复核）**。POST 里 upsert 标签失败时 `return NextResponse.json({ error: tagErr.message }, { status: 500 })`——原样泄露数据库报错。同文件 GET/DELETE 与 POST 的 `note_tags.insert` 已用 `serverError`，只有 upsert 这一支漏了。
2. **属实（请复核）**。POST 的 `await request.json()` 无 try/catch：非法 JSON 直接抛 → 未处理 500。
3. **属实（请复核）**。缺 `tag_id`/`name` 已有 400「需要提供 tag_id 或 name」；23505 重复打标当成功——这两点保持不变。
4. **属实（请复核）**。GET 已用 `serverError`；DELETE 已用 `serverError`。DELETE 0 行仍 `{ success: true }`——**保持**（幂等移除；客户端 `removeTagMutationFromResponse` 只看 `ok`，改成 404 会误回滚乐观更新）。

说明：调用方主要是 `components/tags/use-tags.ts`（`base=note` → `/api/notes`）与 `auto-tag-dialog.tsx`；客户端已用 `readAddTagMutation` / `removeTagMutationFromResponse` 按 HTTP 状态判定，新 400/500 通用文案通常无需改客户端。

## 目标
1. **最小改动**。建议在 `apps/web/lib/notes/` 或 `apps/web/lib/tags/` 新增小纯函数（如 `note-tags-api.ts`），集中「解析 POST JSON / 抽出 tag_id|name」；也可复用 `lib/notes/api-mutation.ts` 的 `parseJsonBody`（若语义完全一致）。route 只按结果分支。不要改 `resource-tag-mutation.ts` 的既有契约除非确有必要。
2. POST upsert 标签失败改用 `serverError(tagErr)`（不泄露 message）。
3. POST 请求体非法 JSON → 400 `{ error: "请求格式错误" }`（与 notes CRUD / plugins 文案一致）。
4. 既有语义不变：缺 tag_id/name → 400；23505 → 200 `{ success: true, tag_id }`；成功 insert → 201；GET 展平形状不变；DELETE 成功/0 行仍 `{ success: true }`。
5. mock shim：若有 `/api/notes/:id/tags` handler 则对齐非法 JSON；没有就不动。
6. **单测**：覆盖非法 JSON、合法 body（tag_id / name）、缺字段。不新增依赖。
7. **核对调用方**：`rg "/api/notes/.*/tags"`；确认 use-tags / auto-tag-dialog 在新 400 下仍走失败分支（不假装成功）。只在确有必要时做最小客户端调整并补测。
8. **勿做**：不改 schema/RLS/迁移、`/api/tags`、reading-items tags、notes CRUD、comments/suggestions/move-block、e2e、`globals.css`；不把 DELETE 改成 404；不新增依赖。

## 执行步骤（按顺序）
1. `git checkout master && git pull origin master`（osxkeychain 挂起就用 `git -c 'credential.helper=!gh auth git-credential' pull origin master`），确认 HEAD 为 `3ae3135` 或更新；`git checkout -b fix/notes-tags-api-honesty`。**提交时只 add 本任务业务文件与本目录 PROGRESS.md**；其它未跟踪 `docs/handoff/*` 及别的目录未提交的 PROGRESS 改动保持不动。切分支或 `gh pr merge` 切回 master 被本地 dirty handoff 卡住：先 `git stash push -m …`（只 stash 已跟踪改动），最后 stash pop；不要在特性分支上产生本地 merge 提交。
2. 核对背景 1–4 是否属实，写入 PROGRESS.md。若已修好则说明并停止。
3. 按「目标」做最小修改 + 单测。
4. 本地验证（仓库根目录）：
   - `corepack pnpm -C apps/web exec tsc --noEmit`
   - `corepack pnpm -C apps/web lint`
   - `corepack pnpm -C apps/web exec vitest run`（全量）
   记录退出码与 vitest 数（基线 **2376 passed / 2 skipped**，新增单测相应 +N）。不在本地跑 e2e。
5. 提交 → push → `gh pr create` → 等 CI 五项（verify / db-test / e2e-test / sw-e2e / collab-e2e）全绿 → `gh pr merge --squash --delete-branch` → 本地切回 master 并 pull；确认远端特性分支已删（未删就 `git push origin --delete <分支>`）。不 force push、不直推 master。每步追加 PROGRESS.md（**PR 开出后不要再为 PROGRESS.md 单独推提交，免得重跑 CI**）。CI 失败就看日志修复再普通 push；无关 flake 可 `gh run rerun --failed` 一次。
6. **合并后不要再开只改 PROGRESS.md 的文档 PR**：最终状态写本地 PROGRESS.md（保持未提交），然后**退出进程**。

## 完成定义
- PR 已 squash 合并进 master，本地 master 已同步，远端分支已删，进程已退出。
- 笔记标签 POST 不再泄露 `tagErr.message`；非法 JSON → 400；DELETE 幂等语义不变；客户端正常打标/去标不受影响。
- tsc / lint / vitest 全绿；CI 五项全绿。

## 额度/限流
若额度剩约 3% 或遇限流/配额报错：写 HANDOFF.md + PROMPT.md（已完成/未完成步骤、确切文件与命令）后退出。

## 后续候选（给规划方，本任务不做）
- `notes/[id]/comments` / `suggestions` / `move-block` API 仍泄露 `error.message`（客户端 mutation honesty 已做，API 层仍漏）
- `databases` / `databases/[id]` / rows API 的 `error.message` + 非法 JSON 静默 `{}`
