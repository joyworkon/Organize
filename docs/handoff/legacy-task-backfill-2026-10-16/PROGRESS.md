# legacy 任务块激活回填改为按 block id 定位 — 进度

任务：`runLegacyActivation()` 回填 taskId 时按旧 pos 定位会在网络窗口 pos 漂移后贴错块；
改为按 block id 重新定位，找不到/已被绑定/类型不符则跳过。

## 步骤 1 ✅ 同步与建分支

- master 已是 `26c07a1`（#350），pull 后无新提交。
- 分支：`fix/legacy-task-backfill-by-block-id`（自 26c07a1 建出）。

## 步骤 2 ✅ 代码研读结论

### 现有链路（page.tsx `runLegacyActivation`，~1319 行）

1. 触发：`handleContentUpdate` 里 `isTaskNoteLinkEnabled() && source === "user"` 才调
   `activateLegacyTaskItems`（在途互斥 ref 防重入；系统事务不激活——g0-protocol §4）。
2. 扫描 `editor.state.doc`：`node.type.name === "taskItem" && !node.attrs.taskId`，
   title 取第一个 paragraph 的 textContent（空 →「未命名任务」），checked → status。
   blockId = `attrs.id || genBlockId()`——**生成的 id 只在内存里，未写进文档**（bug 之一）。
3. 规则：0 项 return；>20 项 return（预览 UI 是另一个后续项，不动）。
4. `await supabase.auth.getUser()` → 无 user return；
   `insert tasks`（`reference_managed: true`，status = checked ? "done" : "todo"）→
   error 或条数不符 return。
5. 回填：遍历 scan 时的 `l.pos`，`doc.nodeAt(l.pos)` 仍是 taskItem 就
   `setNodeMarkup(pos, { ...attrs, id, taskId })`；tr 带
   `setMeta("transactionSource", "hydrate")` + `setMeta("addToHistory", false)`。
   **bug：两个 await 期间用户编辑使 pos 漂移 → taskId 可能贴到别的块/已有 taskId 的块，或丢失。**

### taskItem attrs 与扩展

- `TaskItemLinked`（components/editor/extensions/task-item-linked.ts）：官方 TaskItem +
  `taskId` 属性（default null，HTML `data-task-id`）。taskId 空 = legacy。
- `id`（block id）来自 UniqueID（editor-extensions.ts：`UniqueID.configure({ types: BLOCK_ID_TYPES })`），
  `taskItem` 在 BLOCK_ID_TYPES（block-utils.ts）。onCreate 给历史 JSON 补 id；
  appendTransaction 给事务内新节点补 id。运行时仍可能有边界场景缺 id（现有注释如此假设，
  保留防御处理：扫描到缺 id 的节点先补）。
- `checked`（官方属性）→ tasks.status：true→"done"，false→"todo"。

### transactionSource 约定（lib/collab/transaction-source.ts + g0-protocol §4）

- `resolveTransactionSource`：`y-sync$` meta → remote-sync（最高优先）；
  否则 `transactionSource` meta；都没有 → user。
- 回填事务必须：`transactionSource='hydrate'`（不触发再次激活/系统事务语义）+
  `addToHistory=false`（不进 Undo）。hydrate 不等于 remote-sync，仍会 queueSave
  （现有行为，保持）——flushSave 的 RPC 拿到带 taskId 的块后建 task_item_refs。

### 组件生命周期（校验「还是同一篇笔记」的依据）

- `NoteEditorContent` 以 `key={`${noteId}:${accountGeneration}`}` 挂载（page.tsx:125），
  `TipTapEditor` 又 `key={noteId}`（page.tsx:1717）→ 切笔记/换账号必然整组件重挂。
- `onEditorReady` 赋 `editorRef.current`，编辑器 effect cleanup 时置 null
  （tiptap-editor.tsx:526-529）。
- 结论：await 后重新读 `editorRef.current`，要求 **非空、未 isDestroyed、且与扫描时是同一实例**，
  即同时覆盖「编辑器还在」与「仍是同一篇笔记」（实例不变 ⇒ noteId 不变，因 key 重挂）。

### orphaned 回收兜底（跳过的块已建出的任务）

- 保存 RPC（088 迁移内 `save_note_with_tasks` 系）会把「reference_managed 且无任何
  task_item_refs」的任务软删为 `deleted_reason='orphaned'`。回填被跳过的任务没有 ref，
  下次保存即被回收——沿用此兜底，不新增删除逻辑。

### 测试参考

- `components/editor/extensions/task-item-linked.test.ts`：`new Editor({ extensions:
  [StarterKit, TaskList, TaskItemLinked.configure({ nested: true })], content })`
  构造 doc，jsdom 环境（`// @vitest-environment jsdom`）。
- 单测里不用 UniqueID（与该测试一致，纯手造 attrs）。

### 设计要点（步骤 3/4 依据）

- 新文件 `apps/web/lib/notes/legacy-task-activation.ts` 只放纯函数（ProseMirror Node 输入，
  不碰 React/DOM/supabase）：
  - `collectLegacyTaskItems(doc)` → `{ blockId, title, checked, hasStoredId }[]`
    （title/未命名任务/>20 规则保持；**不再记 pos**）；
  - `planLegacyBackfill(doc, items, createdIds)` → `{ updates: {pos, attrs}[], skipped: n }`：
    按 blockId 在当前 doc 里找节点，仅当「仍是 taskItem && attrs.id === blockId &&
    无 taskId」才产出 update；pos 必须从**当前** doc 里查（descendants 扫描，非 nodeAt 旧值）。
    多个相同 id 的块（理论不该有）只回填第一个，其余计 skipped。
- page.tsx 改法：
  a) 扫描后若有 `!hasStoredId` 的项，先同步 dispatch 只补 id 的事务（hydrate +
     addToHistory=false），让 id 落进文档再发网络请求；
  b) 两个 await 之后：`editorRef.current === scannedEditor && !isDestroyed` 否则 return
     （scannedEditor 是扫描时捕获的实例）；
  c) `planLegacyBackfill(editor.state.doc, ...)` 基于当前 doc 回填（hydrate + 不进 Undo）；
  d) 跳过计数写注释指向 orphaned 回收兜底。

## 步骤 3 ✅ 抽纯函数 lib/notes/legacy-task-activation.ts

- `LEGACY_TASK_ACTIVATION_LIMIT = 20`（page 引用同一常量，规则不变）。
- `collectLegacyTaskItems(doc)` → `{blockId, title, checked, hasStoredId}[]`，
  按文档顺序；缺 id 节点分配新 blockId 且 hasStoredId=false。
- `planBlockIdAssignment(doc, items)` → 缺 id 节点的补 id 计划（{pos, attrs}，
  与 collect 同一文档快照同步调用，按文档顺序配对）。
- `planLegacyBackfill(doc, items, createdIds)` → `{updates, skipped}`：当前 doc 里
  「taskItem && 无 taskId && 有 id」按 id 建索引（同 id 只认第一个，匹配即消费，
  防重复 id 贴串）；找不到/createdIds 缺项 → skipped。
- **发现并修正一个隐性差异**：原 page 内联取题用 `node.forEach(... return false)`
  想「取首段」，但 ProseMirror `Fragment.forEach` 的回调返回值不生效（实测
  prosemirror-model@1.25.x 无早退），实际取的是**最后一个**段落；而保存链路
  `lib/task-link.ts` 的 `extractTaskMutations` 是真·首段。抽出后改为真首段
  （for 循环早退），激活时建任务的标题与保存时 mutation 的标题规则一致。
  多段落 taskItem 的标题会从末段文本变为首段文本（对齐意图，PR 正文有说明）。

## 步骤 4 ✅ page.tsx 改造（runLegacyActivation）

- 扫描改用 `collectLegacyTaskItems`（不再记 pos）。
- 有 `hasStoredId=false` 项时，**await 之前**同步 dispatch 补 id 事务
  （`transactionSource='hydrate'` + `addToHistory=false`），id 落进文档。
- `auth.getUser` + `insert tasks` 返回后：`editorRef.current !== editor ||
  editor.isDestroyed` → return（组件按 noteId 重挂/编辑器重建都会换 ref 指向，
  同一实例即同一篇笔记；已建任务交给 orphaned 回收）。
- 回填用 `planLegacyBackfill(editor.state.doc, legacy, createdIds)` 基于当前文档
  按 id 定位；updates 为空就不 dispatch；hydrate + 不进 Undo 语义保持。
- skipped 不新增删除逻辑，注释指向保存 RPC 的 orphaned 兜底。

## 步骤 5 ✅ 单测 lib/notes/legacy-task-activation.test.ts（9 用例）

真实 Tiptap Editor（StarterKit + TaskList + TaskItemLinked + UniqueID
`updateDocument:false` 以保留 id 属性但不自动补 id），编辑用真实事务模拟：

- a) 网络期间目标块前插入新任务块（pos 漂移）→ 仍回填原块，新块不被贴；
- b) 目标块被删除 → skipped，不贴到别的块；
- c) 目标块已被别处赋 taskId → 不覆盖（保留 t-existing）；
- d) 无 id 节点：collect 分配 → planBlockIdAssignment 补进文档 → 按 id 找回回填；
- e) 规则：0 项（空/全绑定）、「未命名任务」、checked 原样、21 项全收集
  （>LIMIT 由调用方跳过）、重复 id 只回填第一个；
- 首段取题（多段 taskItem 取第一段文本）。

## 步骤 6 ✅ 本地验证（退出码）

| 命令 | 结果 |
|---|---|
| `corepack pnpm -C apps/web exec tsc --noEmit` | exit 0 |
| `corepack pnpm -C apps/web lint`（next lint） | exit 0，No ESLint warnings or errors |
| `corepack pnpm -C apps/web exec vitest run` | 全过：229 files passed / 1 skipped；1736 tests passed / 2 skipped |

（vitest 输出里的 `window.focus not implemented` 是 jsdom 噪音，来自既有
notifications-click 测试，非失败。）

## 步骤 7 ✅ 提交 / PR / CI / 合并（任务完成）

- 提交：`d9d8bfd` fix(notes): backfill legacy task ids by block id instead of stale positions
  （只含 3 个代码文件：page.tsx + 新模块 + 新测试；docs/handoff/* 保持未跟踪）。
- PR：https://github.com/joyworkon/Organize/pull/351
- CI：五项全绿（verify 3m22s / e2e-test 8m59s / sw-e2e 4m5s / db-test 1m33s / collab-e2e 10m48s）。
- 合并：squash → master `3422c05`；特性分支本地与远程均已删除；
  master 已 pull 同步，工作树干净（仅 docs/handoff 未跟踪目录）。

## 剩余事项（不在本任务范围）

- >20 项 legacy 的预览确认 UI（另一个后续项，未动）。
- #349 登记的其他遗留项未动。

