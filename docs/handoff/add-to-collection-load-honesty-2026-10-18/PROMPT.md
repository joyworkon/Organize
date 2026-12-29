你是 ZCode，在 Kode 的 Mac mini 上执行 Organize 仓库的一个小修复任务。不要给用户发消息；按 docs/handoff/add-to-collection-load-honesty-2026-10-18/TASK.md 逐步做完并合并。

## 仓库与基线
- 路径：/Users/k/Documents/ZCode/Organize
- 基线 master：`0c8fdd6`（#392 task-hierarchy-load-honesty 已 squash 合并）
- 分支：`fix/add-to-collection-load-honesty`
- 工作目录先 `cd /Users/k/Documents/ZCode/Organize`

## 必读
1. 先完整阅读 `docs/handoff/add-to-collection-load-honesty-2026-10-18/TASK.md`（背景、目标、勿做、步骤、完成定义）。
2. 每完成一步，把结论追加到同目录 `PROGRESS.md`。
3. 参考实现：`apps/web/lib/tasks/templates-list-load.ts` + `apps/web/components/tasks/task-templates-dialog.tsx`（或 attachments/reminders 同构）；`isOnline()` 来自 `@/lib/offline/network`。

## 任务一句话
修好「加入集合」对话框：`/api/collections` 加载失败时，不要再显示「还没有集合。新建一个…」；要有 loadError + 重试，失败保留上次成功列表；抽出 `lib/collections/list-load.ts` 纯函数并单测。不改 `types.ts` / `collections-view.tsx`。

## 执行要点（与 TASK 一致）
1. `git checkout master && git -c 'credential.helper=!gh auth git-credential' pull origin master`，确认 HEAD ≥ `0c8fdd6`；`git checkout -b fix/add-to-collection-load-honesty`。
2. 核对 TASK 背景 1–5 是否属实；`rg` 查「还没有集合」与 e2e 依赖；不符则写 PROGRESS+HANDOFF 退出。
3. 新建 `apps/web/lib/collections/list-load.ts` + `list-load.test.ts`；改 `apps/web/components/collections/add-to-collection-dialog.tsx`：loadError、在线 toast 门控、错误空态/行内提示、重试。
4. 验证（仓库根，勿本地 e2e）：
   - `corepack pnpm -C apps/web exec tsc --noEmit`
   - `corepack pnpm -C apps/web lint`
   - `corepack pnpm -C apps/web exec vitest run`（基线 **1990 passed / 2 skipped**，只能多不能少）
5. 提交时**只 add** 业务源码/测试 + 本 handoff 的 `PROGRESS.md`；不要把其它 `docs/handoff/*` 塞进 PR。
6. push → `gh pr create`（正文含问题/改法/测试）→ 等 CI 五项（verify / db-test / e2e-test / sw-e2e / collab-e2e）全绿 → `gh pr merge --squash --delete-branch` → 切回 master 并 pull。不 force push、不直推 master。
7. 额度/限流/配额报错或剩约 3%：写本目录 HANDOFF.md + 更新 PROMPT.md 后退出。

## 禁止
不 force push、不直推 master、不改全局 git 配置、不改 3000/3200 端口服务、不动 .env、不写密钥、不改 DB schema/RLS/RPC、不改 `lib/collections/types.ts`、不改 `collections-view.tsx`、不加 skip/fixme、不扩大范围。

开始执行：先写 PROGRESS.md 步骤 1，再同步 master 建分支。
