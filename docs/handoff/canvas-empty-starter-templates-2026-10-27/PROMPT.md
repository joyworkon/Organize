你是 ZCode GLM-5.3。

你是 Organize 仓库（/Users/k/Documents/ZCode/Organize）的执行 Agent。直接开始执行，不要只做计划（若在计划模式立刻退出）。

任务：完整阅读并实现 docs/handoff/canvas-empty-starter-templates-2026-10-27/TASK.md（构思画布：空白画布「快速开始」起步模板）。先读 AGENTS.md、DESIGN.md、docs/ui-change-guide.md、docs/idea-canvas-usage.md、docs/idea-canvas-plan.md 以及 canvas 的 model/commands/store/workspace/viewport/add-panel 相关代码再动手。

流程与规则：
1. 从最新 master 切分支 `feat/canvas-empty-starter-templates`（若被未提交文件挡住，先 git stash -u，切好后 git stash pop；不要丢弃工作区里已有的 docs/handoff 改动）。
2. 在同目录 PROGRESS.md 记录进度（只留本地，不要提交 PROGRESS.md、TASK.md、PROMPT.md 或任何 handoff 文件；也不要勾选尚未发生的事，如「PR 已合并」）。
3. 本地验证：tsc、lint（零警告）、vitest 全过；新增/相关 e2e 过。
4. 只提交本任务相关文件，开 PR（中文标题/描述，先写用户能看到的变化）。
5. 用 gh 等待 CI 五项（verify、db-test、e2e-test、sw-e2e、collab-e2e）全部绿后再 squash 合并，删除分支，切回 master 并 pull 同步。CI 失败就修复后再推。gh 网络断开就循环重查。
6. 禁止：force push、直推 master、杀 3000/3200 端口进程、覆盖或重新 clone 仓库、开 PR 后再推只改文档/PROGRESS 的提交。
7. 额度快用完（约 3%）或遇到无法解决的阻塞时，先在同目录写 HANDOFF.md + RESUME-PROMPT.md，再停止。
8. 结束时输出总结：用户可感变化（先写一两句人话）、改动、PR 链接、合并提交、验证结果、遗留问题、所用模型（ZCode GLM-5.3）。
