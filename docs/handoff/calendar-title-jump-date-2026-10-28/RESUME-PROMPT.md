你在 /Users/k/Documents/ZCode/Organize 续做本地接力任务：**日历标题点选跳转日期**（上一棒 ZCode 撞额度停下）。
先读同目录 TASK.md、PROMPT.md、HANDOFF.md。当前就在分支 `feat/calendar-title-jump-date`，工作区已有上一棒的未提交改动（见 HANDOFF.md）——**不要丢弃、不要 reset、不要重新 clone**，在其基础上审阅、补全、修正。

要求：
1. 按 TASK.md 完成：点标题打开迷你月历跳转；`g` 快捷键；五模式落点正确；尊重周起始/周末；桌面 Popover、手机 Dialog。只用现有设计 token 与共享组件；不改 schema/RPC/队列；不破坏现有 e2e 选择器。
2. 本地验证：`tsc --noEmit`、lint 零警告、相关 vitest、新 e2e。
3. 只提交本任务相关源码/测试（不要提交 docs/handoff 下其他目录或任何 PROGRESS.md）。开 PR，等 CI 五项（verify、db-test、e2e-test、sw-e2e、collab-e2e）全绿后 squash 合并，并把本地 master 同步到合并提交。
4. 不 force push、不直推 master；不杀 3000/3200 端口进程；不覆盖 clone；开 PR 后不要再推只改文档/PROGRESS 的提交；PROGRESS.md 只留本地；合并切回 master 若被未提交文件挡住先 stash 再恢复。
5. 额度约 3% 前更新 HANDOFF.md + RESUME-PROMPT.md 并停手。
6. 完成后在本目录更新 PROGRESS.md（本地），用中文写清：用户能感受到的变化、PR 链接、合并提交、验证结果、所用 Agent（Grok CLI grok-4.7）。

开始做吧。
