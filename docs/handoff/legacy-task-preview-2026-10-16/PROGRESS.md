# >20 legacy 激活预览确认 — 进度

任务：`runLegacyActivation` 在 legacy 项 >20 时不再静默跳过，改弹确认预览；
确认后走与 ≤20 相同的激活+按 id 回填路径；取消不动作。

## 步骤 1：分支 ✅

- master 已同步，HEAD = `3422c05`（#351）。
- 分支：`fix/legacy-task-activation-preview`。

## 步骤 2：代码调研 ✅（2026-10-16）

结论：

- **触发链**：`app/(main)/notes/[id]/page.tsx` `handleContentUpdate` → 仅
  `isTaskNoteLinkEnabled() && source === "user"` 时 `void activateLegacyTaskItems(newContent)`
  （`activateLegacyInFlightRef` 做在途互斥）。系统事务（hydrate/remote-sync 等）不触发。
- **`runLegacyActivation`**（page.tsx:1325）当前流程：
  1. `collectLegacyTaskItems(editor.state.doc)` 收集（纯函数）；
  2. `legacy.length === 0` return；
  3. `legacy.length > LEGACY_TASK_ACTIVATION_LIMIT`(20) **静默 return ← 本次改动点**；
  4. 同步补 id：`planBlockIdAssignment` + `setNodeMarkup`，meta `hydrate` + `addToHistory=false`（必须在任何 await 前）；
  5. `await supabase.auth.getUser()`；无 user return；
  6. 批量 insert tasks（`reference_managed: true`），`created.length !== legacy.length` return；
  7. 网络后校验 `editorRef.current !== editor || editor.isDestroyed` → return；
  8. `planLegacyBackfill`（按 block id 在**当前**文档重定位）+ dispatch（hydrate，不进 Undo）。
- **纯函数模块** `lib/notes/legacy-task-activation.ts`：`LEGACY_TASK_ACTIVATION_LIMIT=20`、
  `collectLegacyTaskItems` / `planBlockIdAssignment` / `planLegacyBackfill`，测试
  `legacy-task-activation.test.ts`（真实 Tiptap schema，jsdom）。
- **`showConfirm`**（`components/ui/prompt-dialog.tsx`）：Promise 风格，resolve `true`=确认；
  取消/关闭/被新弹窗顶替 resolve `false`（安全默认=取消）。`PromptHost` 已挂
  `(main)/layout.tsx:48`，编辑页可直接用。列表页范例 `notes/page.tsx:652`。
- **弹窗 await 窗口注意**：Radix Dialog 是模态（本地编辑被挡），但 remote-sync 仍可能改文档；
  确认返回后按任务书要求重校验 `editorRef.current !== editor || editor.isDestroyed`。
  补 id 的顺序配对不变量（collect 与 planBlockIdAssignment 同一快照）在 ≤20 路径保持不变；
  >20 路径按任务书顺序：确认 → 重校验 → 补 id（在当前文档上）→ 后续同原路径。

## 步骤 3：纯辅助函数 ✅

`lib/notes/legacy-task-activation.ts` 新增（均为纯函数，无 React）：

- `LEGACY_ACTIVATION_SAMPLE_SIZE = 5`；
- `buildLegacyActivationPreview(items)` → `{ count, sampleTitles }`（前 5 条标题，标题即
  collect 出的 `item.title`，不再二次处理）；
- `needsLegacyActivationConfirm(count)` → `count > LEGACY_TASK_ACTIVATION_LIMIT`；
- `buildLegacyActivationConfirmOptions(preview)` → `{ title, description, confirmText }`
  （结构兼容 `ConfirmOptions`；title「批量创建 N 个关联任务？」，description 含
  「将创建 N 个关联任务并绑定到对应待办块：」+ 顿号列出样例标题，超出 5 条加
  「……等共 N 项」；confirmText「创建任务」）。

## 步骤 4：page.tsx 改造 ✅

`runLegacyActivation`（原 1325 行起）：

- `length === 0` 仍直接 return；
- `needsLegacyActivationConfirm(legacy.length)` 时
  `await showConfirm(buildLegacyActivationConfirmOptions(buildLegacyActivationPreview(legacy)))`：
  取消/被顶替（resolve false）→ return；确认后若
  `editorRef.current !== editor || editor.isDestroyed` → return（与网络后校验一致）；
- 其余流程（同步补 id → getUser → insert → 实例校验 → planLegacyBackfill →
  hydrate + addToHistory=false）与原 ≤20 路径完全一致，未改；
- import：`LEGACY_TASK_ACTIVATION_LIMIT` 换成三个新辅助 + `showConfirm`；
- 触发面未扩大（仍只在 user 路径的 `activateLegacyTaskItems` 内，hydrate/remote-sync 不触发）。

## 步骤 5：单测 ✅

`legacy-task-activation.test.ts` 新增 describe「>20 预览确认辅助」6 个用例：
preview（0 / ≤5 全量 / >5 截断 count 仍全量）、needsLegacyActivationConfirm
（0 / 20 / 21 边界）、confirm 文案（全量列举与「……等共 21 项」后缀、confirmText）。
旧用例 9 个未动。

## 步骤 6：本地验证 ✅

- `corepack pnpm -C apps/web exec tsc --noEmit` → exit 0
- `corepack pnpm -C apps/web lint` → exit 0（No ESLint warnings or errors）
- `corepack pnpm -C apps/web exec vitest run` → exit 0（1742 passed | 2 skipped）

## 步骤 7：提交 / PR / 合并 ✅（完成）

- commit：`3353f8e fix(notes): confirm before activating more than 20 legacy task items`
  （只含 3 个代码文件，docs/handoff/* 未跟踪）。
- PR #352：https://github.com/joyworkon/Organize/pull/352
- CI 五项全绿：verify / db-test / e2e-test / sw-e2e / collab-e2e 全 pass。
- 已 `gh pr merge --squash --delete-branch`，master 同步至 `821f49b`，特性分支已删。

## 任务完成，无剩余事项。

