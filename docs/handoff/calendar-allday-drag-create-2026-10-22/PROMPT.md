你是 ZCode（GLM-5.3）。Organize 仓库路径：/Users/k/Documents/ZCode/Organize。使用 yolo 模式直接执行，不要停在计划阶段。

## 续做意图（CONTINUE，不是新开）
从上一家 Codex gpt-6.1-sol 的 handoff **继续**完成 `calendar-allday-drag-create`。
先读同目录：
- TASK.md（目标与验收，勿改目标）
- HANDOFF.md（Codex 撞限交接与勘察结论）
- PROGRESS.md（本地进度，只更新不提交）

Codex 只做了勘察、无代码提交。基线仍是 master `4f0285b41f1d3292b26e7cbf4d51b18c264efa1b`。分支：`feat/calendar-allday-drag-create`（若已在该分支且 HEAD=基线可直接干；否则从最新 master 确保该分支指向 4f0285b）。

## 要实现什么
桌面**月格**与**日/周全天行**：拖选空白区域新建**跨天全天**事件（轻点仍为单日全天）。
- 扩展 `CalendarCreateRange`：显式 `allDay?: boolean`；改 `initialCalendarSchedule`，拖选多日不得建成定时。
- 复用 #508 已有跨天全天预览/保存/标签；复用定时区拖选的 moved/suppressClick 思路。
- 勿与月视图任务改期、全天条拖动、peek、右键、完成勾选冲突；手机议程不做拖选。
- **不要重做** #502 / #505 / #508 / #510。

先读 AGENTS.md、DESIGN.md、docs/ui-change-guide.md 日历相关段，以及 `calendar-quick-create.tsx`、`task-month-view.tsx`、`calendar/page.tsx`。

## 流程与规则
1. 若 checkout/pull master 被未提交文件挡住：`git stash -u` → 操作 → `git stash pop` 恢复；不要丢 docs/handoff。
2. 在本目录 PROGRESS.md 记进度（**只留本地，不要提交 PROGRESS 或其他 handoff 文件**）。
3. 本地：tsc、lint（零警告）、相关 vitest；相关 e2e 尽量过。
4. 只提交本任务源码/测试，开 PR（中文标题/描述，先写用户能感受到的变化）。
5. 用 gh 等 CI 五项全绿（verify、db-test、e2e-test、sw-e2e、collab-e2e）后 **squash-merge**，删分支，切回 master 并 pull。CI 红就修再推。
6. 禁止：force push、直推 master、杀 3000/3200、覆盖或重新 clone、开 PR 后再推只改文档/PROGRESS 的提交。
7. 额度快到约 3% 或无法继续时：先写/更新 HANDOFF.md（完成/未完成/下一步/分支提交）再停。
8. 结束总结：用户可感变化（先一两句人话）、改动、PR、合并提交、验证、遗留、模型（ZCode GLM-5.3）。
