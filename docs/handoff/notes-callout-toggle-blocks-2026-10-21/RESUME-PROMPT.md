你在 /Users/k/Documents/ZCode/Organize，分支 feat/notes-callout-toggle-blocks。这是接力续做：上一轮（你自己，ZCode GLM-5.3）在 2026-10-21 17:14 北京时间撞 5 小时上限中断，限额约 19:20:49 北京时间已重置。

先读 docs/handoff/notes-callout-toggle-blocks-2026-10-21/ 下的 TASK.md、PROMPT.md、PROGRESS.md、HANDOFF.md（最后一节最重要），PROMPT.md 里的所有规则照旧有效。

工作区里的未提交改动是上一轮成果，保留并在其基础上继续，不要 reset/checkout 丢弃。实现与单测/e2e 文件大体已齐，重点做核对与验证，然后提交开 PR。

完成：对照 TASK 验收 → 本地 tsc/lint/vitest 全量 + e2e/notes-callout-toggle.spec.ts → 只提交本任务 apps/web 相关文件（勿纳入 docs/handoff 历史垃圾）→ 开 PR → CI 五项全绿后 squash 合并 → 切回 master 并 pull（被未提交文件挡住先 stash 再恢复）。

不 force push、不直推 master、不杀 3000/3200 端口进程、不覆盖 clone、开 PR 后不推只改文档/PROGRESS 的提交，PROGRESS.md 只留本地。额度约 3% 前在 HANDOFF.md 写交接。今天不要启动 Codex。
