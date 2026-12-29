# 任务：legacy 任务块激活回填改为按 block id 定位（规划：五狗；执行：ZCode）

仓库 /Users/k/Documents/ZCode/Organize，基线 master `26c07a1`（#350 已合并）。只做下面这一件事，不要扩大范围。

## 背景
#349 交接登记的第二个遗留项：「legacy 任务块异步按旧位置回填」。
`apps/web/app/(main)/notes/[id]/page.tsx` 里的 `runLegacyActivation()`（约 1319 行起）：
- 先扫描 `editor.state.doc`，记下无 `taskId` 的 taskItem 的 **pos**；
- 然后 `await supabase.auth.getUser()` 和批量 `insert tasks`（网络窗口）；
- 回来后用**旧的 pos** `doc.nodeAt(l.pos)` 去 `setNodeMarkup` 回填 taskId。
网络期间用户继续打字/删除/移动块，pos 会漂移：taskId 可能贴到别的 taskItem 上、贴到已有 taskId 的块上，或丢失。
另外，无 block id 的节点在扫描时只是在内存里 `genBlockId()`，文档里并没有这个 id，回来后无法按 id 找回。

## 目标
回填时按 **block id** 重新定位节点，绝不依赖旧 pos；找不到/已被绑定/类型不符的块跳过，不贴错。不改任务表结构、`task_item_refs` RPC、保存协议、revision、mutation 队列、权限；保持「系统事务不激活 legacy、回填不进 Undo、source='hydrate'」的现有语义（见 docs/g0-protocol.md §4）。

## 执行步骤（按顺序，一步做完再做下一步）
1. `git checkout master && git pull origin master`，确认 HEAD 为 26c07a1 或更新；`git checkout -b fix/legacy-task-backfill-by-block-id`。
2. 读 `runLegacyActivation` / `activateLegacyTaskItems` 全部代码，再读 `components/editor/extensions/task-item-linked.ts`（及其 test）、`lib/task-link.ts`（及其 test）、docs/g0-protocol.md §4，确认 taskItem 的 attrs（id / taskId / checked）和 transactionSource 约定。把结论写进 PROGRESS.md。
3. 抽出纯函数到新文件 `apps/web/lib/notes/legacy-task-activation.ts`（不碰 React/DOM/supabase，便于测试），例如：
   - `collectLegacyTaskItems(doc)`：返回 `{ blockId, title, checked, hasStoredId }[]` 的收集逻辑（保持现有 title/"未命名任务"/>20 跳过 规则）；
   - `planLegacyBackfill(doc, items, createdIds)`：按 blockId 在**当前** doc 里重新查找节点，只对「仍是 taskItem、attrs.id 等于该 blockId、仍无 taskId」的节点产出 `{ pos, attrs }`；其余跳过并计数。
4. 修改 `page.tsx`：
   a) 扫描后，若有节点缺 block id，**在发网络请求之前**先同步 dispatch 一个只补 id 的事务（`transactionSource='hydrate'`、`addToHistory=false`），让 id 真正落进文档；
   b) 网络返回后，先确认编辑器还在、仍是同一篇笔记（editorRef/笔记 id 没变），否则直接 return；
   c) 用 `planLegacyBackfill` 基于**当前** `editor.state.doc` 重新定位并回填 taskId；同样 `hydrate` + `addToHistory=false`。
   d) 跳过的块对应新建出来但没绑上的任务：沿用现有 orphaned 回收兜底，不新增删除逻辑；在代码注释里说明。
5. 补单测 `apps/web/lib/notes/legacy-task-activation.test.ts`（vitest），至少覆盖：
   a) 网络期间在目标块前面插入新段落（pos 漂移）→ 仍回填到正确的块；
   b) 网络期间目标块被删除 → 跳过，不贴到别的块；
   c) 网络期间目标块已被别处赋了 taskId → 不覆盖；
   d) 原本无 block id 的节点：补 id 后能按 id 找回；
   e) 原有规则不变：0 项不动作、>20 项跳过、空标题为「未命名任务」、checked→done。
   用 ProseMirror/Tiptap 现有 schema 构造 doc（参考 task-item-linked.test.ts 的做法），不要 mock 掉定位逻辑本身。
6. 本地验证并记录退出码：`corepack pnpm -C apps/web exec tsc --noEmit`、`corepack pnpm -C apps/web lint`、`corepack pnpm -C apps/web exec vitest run`（以仓库 package.json 实际脚本为准）。全部通过才继续。
7. 提交（如 `fix(notes): backfill legacy task ids by block id instead of stale positions`），只 add 本次代码文件（docs/handoff/* 保持未跟踪）；push 分支，`gh pr create`，正文写清问题、改法、测试。等 CI 全绿后 `gh pr merge --squash --delete-branch`，再 `git checkout master && git pull` 同步。CI 失败就看真实日志修；若是 Docker Hub 限流这类与改动无关的基础设施失败，重跑该 job；修不了就停下写交接。

## 禁止
不 force push、不直推 master、不改 3000/3200 端口上的服务、不动 .env、不写密钥、不改 >20 项预览 UI（那是另一个后续项）、不顺手修其他遗留项或 use-linked-task-sync.ts 的 lint 配置问题。

## 额度与交接（必须遵守）
官方没有"额度降到 3%"的事件钩子，你要自己保证：
- 每完成上面一个步骤，就把进度追加写到 `docs/handoff/legacy-task-backfill-2026-10-16/PROGRESS.md`（做了什么、当前分支/提交、下一步）。这样随时断掉下一个 Agent 都能接。
- 若你能查到自己的额度，剩余 ≤5% 时开始准备交接，≤3% 时立即停新工作。
- 一旦遇到额度/限流/配额类报错，立刻停止编码，写 `docs/handoff/legacy-task-backfill-2026-10-16/HANDOFF.md`（目标、分支、HEAD、已完成、未完成、验证结果、下一步）和可直接粘贴的 `PROMPT.md`，然后退出。

## 结束汇报（中文）
做了什么、分支/提交/PR 链接、各验证命令结果、是否合并、剩余事项。
