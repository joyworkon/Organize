你是 ZCode（GLM-5.3）。立刻执行，不要计划模式（若在计划模式立刻 ExitPlanMode）。Organize 仓库路径：/Users/k/Documents/ZCode/Organize。

任务：完整阅读并实现 docs/handoff/calendar-unscheduled-tray-2026-10-22/TASK.md（日历：未排期任务托盘 + 拖入排期 + 拖动改期可撤销）。

先读 AGENTS.md、DESIGN.md、docs/ui-change-guide.md、docs/design/page-specs.md（待办日历），以及 TASK.md 列出的文件。

## 基线
- 最新 master：`c7d94caf59632260d564d6c8dacd776d94d18e44`（PR #516 已合）。
- 分支名：`feat/calendar-unscheduled-tray`。
- 模型：ZCode GLM-5.3（Codex 额度用尽，约北京时间 12:06 恢复）。若反复翻车，写 HANDOFF 说明。

## 流程与规则
1. 从最新 master 切分支（`git fetch origin master && git merge --ff-only origin/master` 或等价；若未提交文件挡住切换，先 `git stash -u`，切好后 `git stash pop`；不要丢 docs/handoff）。
2. 在同目录 PROGRESS.md 记录进度与设计决策（**只留本地，不提交 PROGRESS.md 或任何 handoff 文件**）。只在 PR 真正合并后才勾「已合并」。
3. 实现 TASK.md 全部目标行为；补纯函数单测 + 组件/编排测 + 至少 2 条 e2e；回归既有日历 e2e。
4. 本地验证：`npx tsc --noEmit`、lint（零警告）、`npx vitest run`；相关 e2e 尽量过。
5. 只提交本任务源码/测试，开 PR（中文标题/描述，**先写用户能感受到的变化**）。
6. 用 gh 等 CI 五项全绿（verify、db-test、e2e-test、sw-e2e、collab-e2e）后 **squash-merge**，删远程分支，切回 master 并 pull（被本地改动挡住先 stash 再恢复）。CI 红就修再推。
7. 禁止：force push、直推 master、杀 3000/3200 端口进程、覆盖或重新 clone 仓库、开 PR 后再推只改文档/PROGRESS 的提交。
8. 额度快到约 3% 或无法继续时：先写同目录 HANDOFF.md + RESUME-PROMPT.md（完成/未完成/下一步/分支提交）再停。
9. 结束总结：用户可感变化（先一两句人话）、改动、PR、合并提交、验证、遗留、所用模型（ZCode GLM-5.3）。

## 硬约束
- 界面只用现有设计 token 和共享组件（Button、Sheet、toast、`@/components/icons`）；零新依赖。
- 不改 blockId、document JSON、revision、保存队列、角色 RPC、ydoc 保存顺序；不改任务表结构。
- 不在编辑器/画布/日历祖先加 `transform`/`contain`。
- 保持现有 e2e 选择器（必要时同步改测试）；新开关稳定 `aria-label="未排期任务"`。
