你是 Codex。Organize 仓库路径：/Users/k/Documents/ZCode/Organize。立刻开始执行，不要停在计划阶段。

任务：完整阅读并实现 docs/handoff/calendar-timed-overlap-fold-2026-10-22/TASK.md（日历日/周时间网格：重叠定时块折叠为 +N，对齐全天行/月格已有 MAX_LANES 模式）。

先读 AGENTS.md、DESIGN.md、docs/ui-change-guide.md、docs/design/page-specs.md 中日历相关段，以及：
- apps/web/components/tasks/task-month-view.tsx（layoutDayTimedEvents、TimeGridView 定时块渲染、MonthDayPopover）
- apps/web/lib/tasks/calendar-allday-layout.ts（MAX_SPAN_LANES、折叠与 createdId 提升）
- 现有 time-grid 单测/指针测与 e2e 选择器

流程与规则：
1. 从最新 master 切分支 `feat/calendar-timed-overlap-fold`（git pull --ff-only；若未提交文件挡住切换，先 `git stash -u`，切好/拉完后再 `git stash pop` 恢复；不要丢 docs/handoff）。
2. 在 docs/handoff/calendar-timed-overlap-fold-2026-10-22/PROGRESS.md 记录进度与设计决策（**只留本地，不要提交 PROGRESS.md 或其他 handoff 文件**）。
3. 实现 TASK.md 全部目标行为；补纯函数单测 +（建议）组件/指针测 + 至少 1 条 e2e。
4. 本地验证：tsc、lint（零警告）、vitest；相关 e2e 尽量过。
5. 只提交本任务源码/测试，开 PR（中文标题/描述 OK，先写用户能感受到的变化）。
6. 用 gh 等 CI 五项全绿（verify、db-test、e2e-test、sw-e2e、collab-e2e）后 **squash-merge**，删远程分支，切回 master 并 pull。CI 红就修再推。
7. 禁止：force push、直推 master、杀 3000/3200 端口进程、覆盖或重新 clone 仓库、开 PR 后再推只改文档/PROGRESS 的提交。
8. 额度快到约 3% 或无法继续时：先写同目录 HANDOFF.md + RESUME-PROMPT.md（完成/未完成/下一步/分支提交）再停。
9. 结束总结：用户可感变化（先一两句人话）、改动、PR、合并提交、验证、遗留、所用模型（Codex gpt-6.1-sol）。
