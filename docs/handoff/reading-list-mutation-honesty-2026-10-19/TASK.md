# 任务：稍后读列表写操作失败被静默吞掉（规划：五狗；执行：Kimi K3Max）

**执行 Agent：Kimi（`kimi-code/k3` + thinking.effort=max，即 K3Max）**。Codex 约到 2026-10-22 前不可用。难度：小（单一组件写路径诚实性）。

仓库 `/Users/k/Documents/ZCode/Organize`，基线 master `92b7e5c`（#437 database-block-mutation-honesty 已由 Kimi K3Max 合并）。只做下面这件事，不要扩大范围。

## 背景
`docs/design/migration-plan.md` 测试矩阵「data & network」：失败可重试、不假装成功、状态配文字。列表/角色加载诚实性与内嵌数据库块写路径（#437）已修好；规划方核查发现资料库「稍后读」`apps/web/components/library/reading-view.tsx` 的**写路径**仍不诚实：

1. **属实（请复核）**。`updateStatus`（约 394–410 行）：supabase `update reading_status` 后仅 `if (!error) { … }`——失败时 UI 零反馈，用户点状态像没点。
2. **属实**。`togglePin`（约 453–467 行）：先乐观改 `is_pinned`，失败时回滚，但**无任何提示**——用户只看到图钉闪一下又回去。
3. **属实**。`batchUpdateStatus`（约 507–524 行）：`PATCH /api/reading-items/batch` 仅 `if (res.ok) { … toast 成功 }`——`!res.ok` 与网络异常均静默。
4. **属实**。`batchTogglePin`（约 526–541 行）：supabase 批量 update 仅 `if (!error)` 成功分支——失败静默。
5. **属实**。`batchAddTag`（约 563–605 行）：新建标签 `if (!createRes.ok) return` 无提示；批量挂标签仅 `if (res.ok)`——失败静默。无 try/catch，网络抛错也会冒泡/静默取决于调用方。
6. **对照（已诚实，勿改行为）**：`deleteItem` / `batchDelete` 已有 destructive toast；列表加载已有 `loadError` + 重试。本任务不改加载路径。

## 目标
1. **最小改动** `apps/web/components/library/reading-view.tsx`：
   - `updateStatus` / `togglePin` / `batchUpdateStatus` / `batchTogglePin` / `batchAddTag`：失败时必须让用户看见错误。
   - 推荐：`toast({ title: …, variant: "destructive" })`，且**仅在线时弹**（`isOnline()` from `@/lib/offline/network`——该文件已 import；离线由顶栏角标表达，对齐同文件加载失败惯例）。
   - 固定兜底文案示例：「更新阅读状态失败」「置顶失败」「取消置顶失败」「批量更新状态失败」「批量置顶失败」「创建标签失败」「批量添加标签失败」；若响应/ supabase 有 message 可作 `description`。
   - `togglePin`：保留现有乐观更新 + 失败回滚，**补上**失败 toast。
   - `batchAddTag`：包 try/catch；`!createRes.ok` 与 `!res.ok` 均 toast，不要裸 `return`。
   - `batchUpdateStatus`：包 try/catch，网络异常也 toast。
2. **可选纯函数**（推荐，便于单测）：新建例如 `apps/web/lib/reading/list-mutation-result.ts`，把 `{ ok, message? }` / supabase error 映射成展示文案；配 `list-mutation-result.test.ts` 3–6 个用例。不强制——直接在组件里写清分支也可，但须全量 vitest 仍绿。
3. **勿做**：不改 `deleteItem`/`batchDelete` 已有行为、不改列表/统计加载、不改 `ReadingCard`、不改 `/api/reading-items*`、不改 schema/RLS、不改 e2e、不改 `globals.css`、不借机重构多选 UI、不新增依赖、不碰 `handleTagsApplied`（它只是本地乐观展示，真源在 TagSelector）。

## 执行步骤（按顺序）
1. `git checkout master && git pull origin master`（osxkeychain 挂起就用 `git -c 'credential.helper=!gh auth git-credential' pull origin master`），确认 HEAD 为 `92b7e5c` 或更新；`git checkout -b fix/reading-list-mutation-honesty`。**提交时只 add 本任务业务文件与本目录 PROGRESS.md**；其它未跟踪 `docs/handoff/*` 及别的目录未提交的 PROGRESS 改动保持不动。
2. 核对背景 1–6 是否属实，写入 PROGRESS.md。若已修好则说明并停止。
3. 按「目标」做最小修改（+ 可选单测）。
4. 本地验证（仓库根目录）：
   - `corepack pnpm -C apps/web exec tsc --noEmit`
   - `corepack pnpm -C apps/web lint`
   - `corepack pnpm -C apps/web exec vitest run`（全量）
   记录退出码与 vitest 数（基线 **2237 passed / 2 skipped**；若新增单测则相应 +N）。不在本地跑 e2e。
5. 提交 → push → `gh pr create` → 等 CI 五项（verify / db-test / e2e-test / sw-e2e / collab-e2e）全绿 → `gh pr merge --squash --delete-branch` → 本地切回 master 并 pull；确认远端特性分支已删。不 force push、不直推 master。每步追加 PROGRESS.md。CI 失败就看日志修复再普通 push；无关 flake 可 `gh run rerun --failed` 一次。切分支被本地 dirty handoff 卡住：先 `git stash push -m …`（只 stash 已跟踪改动），最后 stash pop。
6. **合并后不要再开只改 PROGRESS.md 的文档 PR**：最终状态写本地 PROGRESS.md（保持未提交），然后**退出进程**。

## 完成定义
- PR 已 squash 合并进 master，本地 master 已同步，远端分支已删，进程已退出。
- 稍后读单条/批量改状态、置顶、加标签失败有可见 destructive toast（在线），不再静默；`togglePin` 失败仍回滚并提示。
- 未改勿做清单文件；tsc / lint / vitest 全绿；CI 五项全绿。

## 额度/限流
若额度剩约 3% 或遇限流/配额报错：写 HANDOFF.md + PROMPT.md（已完成/未完成步骤、确切文件与命令）后退出。
