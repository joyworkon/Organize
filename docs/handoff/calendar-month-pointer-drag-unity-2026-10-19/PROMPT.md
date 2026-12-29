你是 Organize 仓库（/Users/k/Documents/ZCode/Organize）的执行 Agent（Codex ChatGPT App CLI 0.163，模型 **gpt-6.1-sol**）。严格按 docs/handoff/calendar-month-pointer-drag-unity-2026-10-19/TASK.md 从头做到完成定义，不要停下来问确认。

立刻开始执行（本进程已是 `codex exec` + `-s danger-full-access` 或等价全权限；0.163 可能拒 `--full-auto`）。

## 验证与合并规则（必须遵守）

1. **本地验证**：改完后必须跑通  
   - `corepack pnpm -C apps/web exec tsc --noEmit`  
   - `corepack pnpm -C apps/web lint`  
   - `corepack pnpm -C apps/web exec vitest run`  
   （或仓库惯用的 `--filter @organize/web` 等价命令）。不要本地跑 e2e（会占 3000）。
2. **开 PR**：实现通过本地验证后 push 分支并用 `gh pr create`（标题/正文中文或中英均可，写清用户可感知变化与验收点）。
3. **合并**：仅当 CI **五项全绿**（verify / db-test / e2e-test / sw-e2e / collab-e2e）后才 `gh pr merge --squash --delete-branch`。用 `gh pr checks <号> --watch` 或等价轮询等 CI，不要结束进程指望「通知」。
4. **禁止**：force push；直接 push 到 master；杀掉占用 3000/3200 的进程；覆盖或重新 clone 仓库。
5. **开 PR 之后**：不要再推只改文档 / PROGRESS 的提交（会重跑 CI）。`PROGRESS.md` **只留本地、不提交**。
6. **合并后回 master**：若未提交文件挡住 checkout，先 `git stash`（必要时含 `-u` 仅当挡路），`git checkout master && git pull --ff-only origin master`，再 `git stash pop` 恢复。
7. **额度**：官方无精确 3% 钩子；能查额度则约 ≤5% 准备交接，≤3% 或额度/限流报错时立刻停新工作，写本目录 `HANDOFF.md`（目标、分支、HEAD、已完成、未完成、验证、下一步）后退出。若任务比预判难（pointer 跨周行反复失败），也写 HANDOFF，建议换 **gpt-6-astra**。
8. **git 认证**：若 osxkeychain 挂起，用 `git -c 'credential.helper=!gh auth git-credential' …`。

## 工作区与分支

- 先处理工作区：其它 handoff 的本地 PROGRESS/未跟踪文件可能挡路。checkout 前必要时 `git stash push`（优先已跟踪；挡路再考虑 `-u`）。
- `git checkout master && git pull --ff-only origin master`，确认含 `#461` / notes-bubble 或更新的日历基线（至少含 #459 日网格）。
- `git checkout -b fix/calendar-month-pointer-drag-unity`
- 需要时 `git stash pop` 恢复无关本地改动；本任务新文件写在 `docs/handoff/calendar-month-pointer-drag-unity-2026-10-19/`。
- 提交只含本任务业务文件 + 本目录 `TASK.md`/`PROMPT.md`（若策略要求 handoff 进仓）；**不要**提交 `PROGRESS.md`；其它 `docs/handoff/**` 改动保持未暂存。

## 实现顺序

1. **先读** `TASK.md`，再读下列文件，把「月视图 HTML5 拖拽缺口 / 可复用的 TimeGridView pointer 模式」记入本目录 `PROGRESS.md`：  
   - `apps/web/components/tasks/task-month-view.tsx`（`TimeGridView` pointer 范本；`mode === "month"` 桌面周行 `draggable`/`onDrop`/`colFromEvent`）  
   - `apps/web/app/(main)/tasks/calendar/page.tsx`（`onRescheduleTask` / toast）  
   - `apps/web/lib/tasks/reschedule.ts`（`computeDragReschedule`，勿改语义）  
   - `apps/web/components/tasks/task-month-view.test.ts`  
   - 可选：`docs/design/page-specs.md` 待办日历行、`docs/ui-change-guide.md` 日历无页内搜索例外
2. **抽出纯函数**（便于测）：例如 `monthColFromClientX(clientX, rowLeft, rowWidth) → 0..6`（夹紧）；可选 `monthRescheduleTargetDate(weekDates, col, originalStart) → Date`（保时分）。
3. **月桌面拖拽改写**：  
   - 去掉任务条 `draggable` / `onDragStart` / `onDragEnd` 与周行 `onDragOver` / `onDragLeave` / `onDrop`。  
   - 段按钮：`onPointerDown` 开始拖（需 `onRescheduleTask`）；`touchAction: "none"`；capture + move/up/cancel。  
   - `moved` 判定：目标日 ≠ 原 start 日（或位移超过小阈值）才算拖；未 moved → 放行 click / 显式 `onTaskClick`。  
   - 拖中：更新 `dragOverDate` 高亮；画幽灵条；源条降透明。  
   - 松手且 moved：拼 `nextDate`（保时分）→ `await onRescheduleTask(id, nextDate)`。  
   - 跨周行：指针落在哪一行就用那一行的 `week[]` + 列索引（实现要简单稳，勿上库）。
4. **单测**：列夹紧 0/6、负坐标/越界；目标日保时分；`layoutWeekSegments` 既有用例仍绿。不要为整页 RTL 重型 mock，除非已有模式。
5. **回归心智**：日/周网格拖拽仍 pointer；手机月议程无格子拖；年视图点击添加不变；e2e 文案/选择器不动。
6. 本地 tsc / lint / vitest 全绿 → commit（如 `fix(calendar): replace month HTML5 drag with pointer reschedule`）→ push → `gh pr create` → 等 CI 五项绿 → `gh pr merge --squash --delete-branch` → 同步 master。  
7. 每完成一步追加 `PROGRESS.md`（本地 only）。

## 禁止范围

- 不做事件 resize 改时长；不做年视图钻取；不做顶栏/对话框 Button 统一；不做乐观补丁大重构；不做 API/加载诚实性。  
- 不改笔记编辑器 / 画布 CAS·坐标·命中；不加 transform/contain 到日历祖先。  
- 不引入新 UI / DnD 库；不改 DB schema/RLS；不动 `.env`、不写密钥。  
- 不改 `onRescheduleTask` / `computeDragReschedule` 对外语义。

## 结束汇报（中文）

先写**用户能感受到的变化**，再写：模型、分支/提交/PR 链接、合并 commit、vitest 概况、CI 结果、遗留事项。
