你是 Organize 仓库（/Users/k/Documents/ZCode/Organize）的执行 Agent（Codex ChatGPT App CLI 0.163，模型 **gpt-6.1-sol**）。严格按 docs/handoff/calendar-day-time-grid-unity-2026-10-19/TASK.md 从头做到完成定义，不要停下来问确认。

立刻开始执行（本进程已是 `codex exec --full-auto`）。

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
7. **额度**：官方无精确 3% 钩子；能查额度则约 ≤5% 准备交接，≤3% 或额度/限流报错时立刻停新工作，写本目录 `HANDOFF.md`（目标、分支、HEAD、已完成、未完成、验证、下一步）后退出。若任务比预判难（反复失败），也写 HANDOFF，建议换 **gpt-6-astra**。
8. **git 认证**：若 osxkeychain 挂起，用 `git -c 'credential.helper=!gh auth git-credential' …`。

## 工作区与分支

- 先处理工作区：其它 handoff 的本地 PROGRESS/未跟踪文件可能挡路。checkout 前必要时 `git stash push`（优先已跟踪；挡路再考虑 `-u`）。
- `git checkout master && git pull --ff-only origin master`，确认含日历相关最新提交（至少 #458 已在 master）。
- `git checkout -b fix/calendar-day-time-grid-unity`
- 需要时 `git stash pop` 恢复无关本地改动；本任务新文件写在 `docs/handoff/calendar-day-time-grid-unity-2026-10-19/`。
- 提交只含本任务业务文件 + 本目录 `TASK.md`/`PROMPT.md`（若策略要求 handoff 进仓）；**不要**提交 `PROGRESS.md`；其它 `docs/handoff/**` 改动保持未暂存。

## 实现顺序

1. 读 TASK.md 与下列文件，把「日视图缺口 / WeekGridView 硬编码点」记入本目录 `PROGRESS.md`：  
   - `apps/web/components/tasks/task-month-view.tsx`（`WeekGridView`、`DayView`、`mode === "day"|"week"`）  
   - `apps/web/app/(main)/tasks/calendar/page.tsx`（`onDateClick` / `updateTaskSchedule` / `CalendarAddDialog`）  
   - `apps/web/components/tasks/task-month-view.test.ts`  
   - 可选：`docs/design/page-specs.md` 待办日历行、`docs/ui-change-guide.md` 日历无页内搜索例外
2. **通用化时间网格**（优先最小改动，勿复制一整份 DayGrid）：  
   - 列数随 `days.length`（1 或 7）；用 `grid-cols-1` / `grid-cols-7` 或等价动态 class（勿写死读 `days[6]`）。  
   - `countdownsInRange(countdowns, days[0], days[days.length - 1])`。  
   - 表头、幽灵卡、全天行在单列下不崩。
3. **日模式接线**：`mode === "day"` 渲染通用网格且 `days={[selectedDate]}`，传入与周桌面相同的 `onTaskClick` / `onUpdateTaskSchedule` / `onDateClick`。  
   - **保留**手机周视图 `md:hidden` 议程里的列表版 `DayView`（M06）。  
   - 日模式下不要再并排渲染整页列表 `DayView`（避免双 UI）；若需「改期」入口，网格拖拽 + 点卡片进详情即可。
4. **此刻指示线**（日+周网格共用）：可见列含今天时画 now line；可用纯函数例如 `minutesSinceMidnight(date)` 方便单测；`setInterval` 每 60s 刷新，卸载清除。非今天不画。滚动：含今天时优先滚到此刻附近，否则保持约 7:00。
5. **单测**：扩展 `task-month-view.test.ts`——至少覆盖 `days.length === 1` 时布局/范围辅助不假设 7 列；此刻分钟数边界（0:00 / 12:00 / 23:59）若抽出纯函数。不要为整页上 RTL 重型 mock，除非已有模式。
6. 本地 tsc / lint / vitest 全绿 → commit（如 `fix(calendar): use time grid for day view with now indicator`）→ push → `gh pr create` → 等 CI 五项绿 → `gh pr merge --squash --delete-branch` → 同步 master。  
7. 每完成一步追加 `PROGRESS.md`（本地 only）。

## 禁止范围

- 不做事件 resize 改时长；不重写月视图 HTML5 拖拽；不做乐观补丁大重构；不做 API/加载诚实性。  
- 不改笔记编辑器 / 画布 CAS·坐标·命中；不加 transform/contain 到日历祖先。  
- 不引入新 UI 库；不改 DB schema/RLS；不动 `.env`、不写密钥。

## 结束汇报（中文）

先写**用户能感受到的变化**，再写：模型、分支/提交/PR 链接、合并 commit、vitest 概况、CI 结果、遗留事项。
