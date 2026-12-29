# 任务：资源标签添加/移除写失败被静默（规划：五狗；执行：Kimi K3Max）

**执行 Agent：Kimi（`kimi-code/k3` + thinking.effort=max，即 K3Max）**。Codex 约到 2026-10-22 前不可用。难度：小（单 hook 两个写路径）。

仓库 `/Users/k/Documents/ZCode/Organize`，基线 master `16eafe2`（#443 task-list-mutation-honesty 已由 Kimi K3Max 合并）。只做下面这件事，不要扩大范围。

## 背景
`docs/design/migration-plan.md` 测试矩阵「data & network」：失败可重试、不假装成功、状态配文字。`apps/web/components/tags/use-tags.ts`（笔记、稍后读、库详情、侧栏等多处共用的资源标签 hook）：

1. **属实（请复核）**。`addTag` 非 mock 路径：`fetch POST ${base}/${resourceId}/tags` 后只处理 `res.ok`；**`res.ok === false` 时既不回滚乐观加入的临时标签（`temp:<name>` 或已有 id），也不 toast**——UI 一直显示一个其实没加上的标签，直到刷新。
2. **属实（请复核）**。`removeTag` 非 mock 路径：`fetch DELETE` 后**不检查 `res.ok`**（fetch 对 4xx/5xx 不抛异常），失败时标签照样从 UI 消失，并把 `lastSuccessRef` 记成“已删除”。
3. 两个函数的 `catch`（网络异常）只静默回滚，**没有任何可见提示**。
4. mock 路径（`MOCK_BACKEND`）：`removeTag` 的 supabase `.delete()` 忽略 `error`；`addTag` mock 失败（`mockResolveAndLink` 返回 undefined）静默回滚无提示。

## 目标
1. **最小改动**。建议抽一个小纯函数（如 `apps/web/lib/tags/resource-tag-mutation.ts`，参照同目录 `resource-tags-load.ts` 写法），把「响应/结果 → `{ ok: true, tagId? } | { ok: false }`」的判定集中起来，便于单测；hook 只按结果分支。
2. `addTag`：任何失败（`!res.ok`、`res.ok` 但响应无 `tag_id`、网络异常、mock 返回 undefined）→ 移除乐观标签（按 `optimistic.id`）+ destructive toast「添加标签失败，已回滚」，返回 `undefined`。成功路径行为不变（临时 id 替换为真实 id、更新 `lastSuccessRef`）。注意：`res.ok` 但 `data.tag_id` 缺失时现在会留下临时 id，也按失败处理。
3. `removeTag`：`!res.ok`、网络异常、mock 路径 supabase `error` → `setTags(snapshot)` 回滚 + destructive toast「移除标签失败，已回滚」，且**不**更新 `lastSuccessRef`。成功路径行为不变。
4. toast 用项目现有 `import { toast } from "@/hooks/use-toast"`；副作用不要放进 setState updater（AGENTS.md）。
5. **单测**：新增 `apps/web/lib/tags/resource-tag-mutation.test.ts`，覆盖：add 成功（ok+tag_id）；add `!ok`；add ok 但无 tag_id；add 抛异常/响应 json 解析失败；remove 成功；remove `!ok`；mock remove error。如果 hook 层有现成测试方式可补 1–2 条，否则只测纯函数即可。不新增依赖。
6. **勿做**：不改 `refresh`/加载逻辑（`resource-tags-load.ts`）、`mockResolveAndLink` 的内部查找逻辑、标签 API 路由、tag-selector 等调用方 UI、schema/RLS/迁移、e2e、`globals.css`；不新增依赖。

## 执行步骤（按顺序）
1. `git checkout master && git pull origin master`（osxkeychain 挂起就用 `git -c 'credential.helper=!gh auth git-credential' pull origin master`），确认 HEAD 为 `16eafe2` 或更新；`git checkout -b fix/resource-tag-mutation-honesty`。**提交时只 add 本任务业务文件与本目录 PROGRESS.md**；其它未跟踪 `docs/handoff/*` 及别的目录未提交的 PROGRESS 改动保持不动。切分支或 `gh pr merge` 切回 master 被本地 dirty handoff 卡住：先 `git stash push -m …`（只 stash 已跟踪改动），最后 stash pop；不要在特性分支上产生本地 merge 提交。
2. 核对背景 1–4 是否属实，写入 PROGRESS.md。若已修好则说明并停止。
3. 按「目标」做最小修改 + 单测。
4. 本地验证（仓库根目录）：
   - `corepack pnpm -C apps/web exec tsc --noEmit`
   - `corepack pnpm -C apps/web lint`
   - `corepack pnpm -C apps/web exec vitest run`（全量）
   记录退出码与 vitest 数（基线 **2266 passed / 2 skipped**，新增单测相应 +N）。不在本地跑 e2e。
5. 提交 → push → `gh pr create` → 等 CI 五项（verify / db-test / e2e-test / sw-e2e / collab-e2e）全绿 → `gh pr merge --squash --delete-branch` → 本地切回 master 并 pull；确认远端特性分支已删（未删就 `git push origin --delete <分支>`）。不 force push、不直推 master。每步追加 PROGRESS.md。CI 失败就看日志修复再普通 push；无关 flake 可 `gh run rerun --failed` 一次。
6. **合并后不要再开只改 PROGRESS.md 的文档 PR**：最终状态写本地 PROGRESS.md（保持未提交），然后**退出进程**。

## 完成定义
- PR 已 squash 合并进 master，本地 master 已同步，远端分支已删，进程已退出。
- 添加/移除资源标签任何失败（HTTP 非 2xx、缺 tag_id、网络异常、mock error）都回滚 UI 并有可见 toast，不再假装成功；成功路径行为不变。
- 未改勿做清单文件；tsc / lint / vitest 全绿；CI 五项全绿。

## 额度/限流
若额度剩约 3% 或遇限流/配额报错：写 HANDOFF.md + PROMPT.md（已完成/未完成步骤、确切文件与命令）后退出。
