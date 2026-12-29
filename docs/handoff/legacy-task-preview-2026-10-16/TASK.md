# 任务：>20 项 legacy 任务激活前加预览确认（规划：五狗；执行：ZCode）

仓库 /Users/k/Documents/ZCode/Organize，基线 master `3422c05`（#351 已合并）。只做下面这一件事，不要扩大范围。

## 背景
#351 把 legacy 回填改成按 block id 定位后，`runLegacyActivation` 仍在 `legacy.length > LEGACY_TASK_ACTIVATION_LIMIT`（20）时**静默跳过**（见 `page.tsx` 注释「后续 G3 加预览 UI」与 `lib/notes/legacy-task-activation.ts` 顶部注释）。用户一次粘贴/导入很多未绑定任务块时，超过 20 项永远不会激活，也没有任何提示。

## 目标
当 legacy 项数 **>20** 时：弹出确认对话框，展示数量与前若干条标题预览；用户确认后走与 ≤20 相同的激活+按 id 回填路径；取消则什么都不做（块保持 legacy）。不改 LIMIT 数值本身、不改任务表/`task_item_refs`/保存协议、不改 ≤20 的自动激活行为、不碰 `use-linked-task-sync.ts` 的 lint、不做笔记列表其它遗留项。

## 执行步骤（按顺序，一步做完再做下一步）
1. `git checkout master && git pull origin master`，确认 HEAD 为 `3422c05` 或更新；`git checkout -b fix/legacy-task-activation-preview`。
2. 读 `runLegacyActivation` / `activateLegacyTaskItems`、`lib/notes/legacy-task-activation.ts`（及其 test）、`components/ui/prompt-dialog.tsx` 的 `showConfirm` 用法（列表页已有范例）。把结论写进 `docs/handoff/legacy-task-preview-2026-10-16/PROGRESS.md`。
3. 抽出可测的纯辅助（放进 `legacy-task-activation.ts` 或紧邻小模块，勿塞 React）：
   - 例如 `buildLegacyActivationPreview(items)` → `{ count, sampleTitles: string[] }`（sample 取前 5 条标题即可；标题规则与 collect 一致）。
   - 确认/取消分支不改变现有 `planBlockIdAssignment` / `planLegacyBackfill` 语义。
4. 改 `page.tsx` 的 `runLegacyActivation`：
   a) `legacy.length === 0` 仍直接 return；
   b) `legacy.length > LEGACY_TASK_ACTIVATION_LIMIT` 时：`await showConfirm({ title, description })`——title/description 用中文，写清「将创建 N 个关联任务」、列出 sampleTitles（可用换行或顿号），确认文案如「创建任务」、取消即 return；
   c) 用户确认后（以及 ≤20 的原路径）继续：补 id → getUser → insert tasks → 实例校验 → `planLegacyBackfill` 回填；`hydrate` + `addToHistory=false` 语义保持；
   d) 注意：`showConfirm` 是 await，确认前后都要能处理「编辑器已销毁/切笔记」——确认返回后若 `editorRef.current !== editor || editor.isDestroyed` 则 return（与现有网络后校验一致）；不要在确认弹窗期间重复进入（已有 `activateLegacyInFlightRef` 保持）。
   e) 系统事务仍不得触发激活：本改动只动 user 路径里已经触发的 `runLegacyActivation`，勿扩大触发面。
5. 单测：
   - 纯函数：preview 的 count/sampleTitles（0、≤5、>5 截断）。
   - 若便于测 page 编排，可把「是否需要确认 / 确认后是否继续」抽成小函数再测；不要为了测而去 mock 掉定位/回填本身。
   - 现有 `legacy-task-activation.test.ts` 全绿；新增用例不破坏旧规则（0 项、checked、无 id、pos 漂移等）。
6. 本地验证并记录退出码：`corepack pnpm -C apps/web exec tsc --noEmit`、`corepack pnpm -C apps/web lint`、`corepack pnpm -C apps/web exec vitest run`。全部通过才继续。
7. 提交（如 `fix(notes): confirm before activating more than 20 legacy task items`），只 add 本次代码文件（docs/handoff/* 保持未跟踪）；push 分支，`gh pr create`，正文写清问题、改法、测试。等 CI 全绿后 `gh pr merge --squash --delete-branch`，再 `git checkout master && git pull` 同步。CI 失败就看真实日志修；Docker Hub 限流等与改动无关的基础设施失败可重跑该 job；修不了就停下写交接。

## 禁止
不 force push、不直推 master、不改 3000/3200 端口上的服务、不动 .env、不写密钥、不改 LIMIT=20 为别的数、不顺手做笔记列表拖组/并发新建/置顶收藏其它遗留、不改 g0 系统事务激活规则。

## 额度与交接（必须遵守）
官方没有「额度降到 3%」的事件钩子，你要自己保证：
- 每完成上面一个步骤，就把进度追加写到 `docs/handoff/legacy-task-preview-2026-10-16/PROGRESS.md`（做了什么、当前分支/提交、下一步）。这样随时断掉下一个 Agent 都能接。
- 若你能查到自己的额度，剩余 ≤5% 时开始准备交接，≤3% 时立即停新工作。
- 一旦遇到额度/限流/配额类报错，立刻停止编码，写 `docs/handoff/legacy-task-preview-2026-10-16/HANDOFF.md`（目标、分支、HEAD、已完成、未完成、验证结果、下一步）和可直接粘贴的 `PROMPT.md`，然后退出。

## 结束汇报（中文）
做了什么、分支/提交/PR 链接、各验证命令结果、是否合并、剩余事项。
