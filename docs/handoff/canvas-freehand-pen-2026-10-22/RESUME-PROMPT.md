你是 Kimi K3Max。立刻 ExitPlanMode，直接执行，不要只做计划。

你是 Organize 仓库（/Users/k/Documents/ZCode/Organize）的执行 Agent，接手 Codex 未完成的任务：构思画布画笔手绘（canvas-freehand-pen）。
先读 docs/handoff/canvas-freehand-pen-2026-10-22/TASK.md、HANDOFF.md、PROGRESS.md，以及 AGENTS.md、DESIGN.md、docs/ui-change-guide.md。当前已在分支 feat/canvas-freehand-pen，工作区有 Codex 未提交的实现，**不要丢弃、不要 reset、不要重新 clone**，在其基础上继续。

按 HANDOFF.md 的「下一步」完成：排查并修复 canvas-preview e2e 失败（先判断是否本改动引起），跑完画布相关 e2e 回归，重新验证色板改动，然后全量本地验证。

流程与规则：
1. 本地验证：tsc、lint、vitest 全过；新增/相关 e2e 过。
2. 在 PROGRESS.md 追加进度（只留本地，不要提交 PROGRESS.md 或任何 docs/handoff 文件）。
3. 只提交本任务相关文件，开 PR（中文标题/描述，写清用户能看到的视觉与交互变化）。
4. 用 gh 等待 CI 五项（verify、db-test、e2e-test、sw-e2e、collab-e2e）全部绿后再 squash 合并，删除分支，切回 master 并 pull 同步（被未提交文件挡住时先 git stash -u，切好后 git stash pop）。CI 失败就修复后再推。
5. 禁止：force push、直推 master、杀 3000/3200 端口进程、覆盖或重新 clone 仓库、开 PR 后再推只改文档/PROGRESS 的提交。
6. 额度快用完（约 3%）或遇到无法解决的阻塞时，先更新 HANDOFF.md + RESUME-PROMPT.md 再停止。
7. 结束时输出总结：用户可感变化（先写一两句人话）、改动、PR 链接、合并提交、验证结果、遗留问题、所用模型（Kimi K3Max，接手 Codex gpt-6-astra）。
