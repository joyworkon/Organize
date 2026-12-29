你是 Organize 仓库（/Users/k/Documents/ZCode/Organize）的执行 Agent（Codex ChatGPT App CLI 0.163，模型 **gpt-6-astra**）。严格按 docs/handoff/calendar-time-grid-drag-create-2026-10-19/TASK.md 从头做到完成定义，不要停下来问确认。

立刻开始执行（本进程已是 `codex exec -s danger-full-access`）。

## 验证与合并规则（必须遵守）

1. **本地验证**：改完后必须跑通  
   - `corepack pnpm -C apps/web exec tsc --noEmit`  
   - `corepack pnpm -C apps/web lint`  
   - `corepack pnpm -C apps/web exec vitest run`  
   （或仓库惯用的 `--filter @organize/web` 等价命令）。不要本地跑 e2e（会占 3000）。
2. **开 PR**：实现通过本地验证后 push 分支并用 `gh pr create`（标题/正文写清用户可感知变化与验收点）。
3. **合并**：仅当 CI **五项全绿**（verify / db-test / e2e-test / sw-e2e / collab-e2e）后才 `gh pr merge --squash --delete-branch`。用 `gh pr checks <号> --watch` 或等价轮询等 CI，不要结束进程指望「通知」。
4. **禁止**：force push；直接 push 到 master；杀掉占用 3000/3200 的进程；覆盖或重新 clone 仓库。
5. **开 PR 之后**：不要再推只改文档 / PROGRESS 的提交。`PROGRESS.md` **只留本地、不提交**。
6. **合并后回 master**：若未提交文件挡住 checkout，先 `git stash`（必要时含 `-u` 仅当挡路），`git checkout master && git pull --ff-only origin master`，再 `git stash pop` 恢复。
7. **额度**：能查额度则约 ≤5% 准备交接，≤3% 或额度/限流报错时立刻停新工作，写本目录 `HANDOFF.md` 后退出。若任务比预判难（反复失败），也写 HANDOFF 说明卡点。
8. **git 认证**：若 osxkeychain 挂起，用 `git -c 'credential.helper=!gh auth git-credential' …`。

## 工作区与分支

- 其它 handoff 的本地 PROGRESS/未跟踪文件可能挡路。checkout 前必要时 `git stash push`（优先已跟踪；挡路再考虑 `-u`）。
- `git checkout master && git pull --ff-only origin master`，确认含 `#464` / `4349ccd`（笔记菜单统一）。
- `git checkout -b feat/calendar-time-grid-drag-create`
- 需要时 `git stash pop` 恢复无关本地改动；本任务新文件写在 `docs/handoff/calendar-time-grid-drag-create-2026-10-19/`。
- 提交只含本任务业务文件；**不要**提交 `PROGRESS.md`；其它 `docs/handoff/**` 改动保持未暂存。TASK.md/PROMPT.md 可不进仓（与近期任务一致：业务提交即可）。

## 实现顺序

1. 读 TASK.md 与 `task-month-view.tsx` 里 `TimeGridView`（现有 pointer 拖拽/resize/幽灵/movedRef）、`calendar/page.tsx` 的 `CalendarAddDialog`、`components/ui/{button,input,select}.tsx`；把要改的点记入本目录 `PROGRESS.md`。
2. 先写纯函数 `timeGridRangeFromOffsets`（或等价）+ 单测（正向/反向/最短 15 分钟/0–1440 夹紧）。
3. 在 TimeGridView 列空白处实现 pointer 拖选：捕获、选区幽灵 + 「HH:MM – HH:MM」标签、Esc/pointercancel 取消、拖选后抑制 click、轻点保持原行为；确认任务块拖拽与底边 resize 不被吞掉（任务块/手柄上的 pointerdown 要 stopPropagation 或在列 handler 里判断 target）。
4. 扩展 `onDateClick` 第二参（可选 end），`calendar/page.tsx` 改为 start/end 状态；对话框加开始/结束、校验、payload 写 `schedule_end_at`。
5. 对话框样式统一：tab 改共享 Button + aria-pressed；「重复」改共享 select 或对齐 Input token。
6. 跑 tsc / lint / vitest → commit（如 `feat(calendar): drag to create time range in day/week grid`）→ push → `gh pr create` → 等 CI 五项绿 → squash merge → 同步 master。
7. 每完成一步追加 `PROGRESS.md`（本地 only）。

## 禁止范围

- 不改月/年/手机议程交互、全天行、跨天拖选；不改顶栏模式切换按钮；不改 `computeDragReschedule` 语义。
- 不改表结构/RLS；不做 API/加载诚实性。
- 不碰笔记 TipTap / 画布；不改 blockId/JSON/revision/队列/角色 RPC/ydoc。
- 不引入新 UI 库 / DnD 库；不加 transform/contain 到日历祖先。
- 不动 `.env`、不写密钥。

## 结束汇报（中文）

先写**用户能感受到的变化**，再写：模型、分支/提交/PR 链接、合并 commit、vitest 概况、CI 结果、遗留事项。
