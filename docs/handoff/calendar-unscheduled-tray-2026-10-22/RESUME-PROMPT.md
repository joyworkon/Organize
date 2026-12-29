立刻 ExitPlanMode，直接执行。你在 /Users/k/Documents/ZCode/Organize，分支 feat/calendar-unscheduled-tray。

这是接力续做：ZCode GLM-5.3 做到一半后 Turn cancelled，重启又因 bigmodel project_token_request_failed 失败。先读同目录 TASK.md、PROMPT.md、PROGRESS.md、HANDOFF.md（HANDOFF 最重要）。PROMPT.md 规则照旧。

工作区未提交改动是上一轮成果（calendar-unscheduled*.ts/tsx、undo-toast.ts、page.tsx、task-month-view.tsx、use-task-mutations.ts 等），**保留并在其基础上继续**，禁止 reset/checkout/stash drop 丢弃。

已基本有：筛选/落点纯函数+单测、undo helper、托盘组件+组件测、月格/日周外部拖预览与 page 编排、改期撤销 toast、手机 Sheet。

还缺：
1. 对照 TASK 验收扫一遍缺口（尤其日周时间格拖入、Esc/取消、撤销恢复）。
2. **至少 2 条 e2e**（拖入月格；拖入时间格并点撤销）；回归既有日历 e2e。PROGRESS 勾选不可全信。
3. tsc / lint（零警告）/ vitest 全量 / 相关 e2e。
4. 只提交本任务源码与测试，开 PR（中文，先写用户能感变化）→ CI 五项（verify、db-test、e2e-test、sw-e2e、collab-e2e）全绿后 squash 合并 → 删远程分支 → 切回 master 并 pull（未提交文件挡住先 stash 再恢复）。
5. 禁止：force push、直推 master、杀 3000/3200 端口、覆盖 clone、开 PR 后再推只改文档/PROGRESS；PROGRESS/handoff 只留本地。额度约 3% 前写 HANDOFF。

结束总结：用户可感变化、改动、PR、合并提交、验证、遗留、模型（Kimi K3Max / kimi-code/k3）。
