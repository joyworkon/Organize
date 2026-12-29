你在 /Users/k/Documents/ZCode/Organize，分支 feat/calendar-event-context-menu。这是接力续做：上一轮（你自己，ZCode）撞额度中断。
先读 docs/handoff/calendar-event-context-menu-2026-10-21/ 下的 TASK.md、PROMPT.md、PROGRESS.md、HANDOFF.md（最后一节最重要），PROMPT.md 里的所有规则照旧有效。
工作区里的未提交改动是上一轮成果，保留并在其基础上继续，不要 reset/checkout 丢弃。
注意 PROGRESS 里说 e2e calendar-task-menu.spec.ts 已写，但实际不存在，必须补写。
完成：核对所有视图接入 → 补 e2e → tsc/lint/vitest 全量 + 相关 e2e → 提交 → 开 PR → CI 五项全绿后 squash 合并 → 切回 master 并 pull（被未提交文件挡住先 stash 再恢复）。
不 force push、不直推 master、不杀 3000/3200 端口进程、不覆盖 clone、开 PR 后不推只改文档/PROGRESS 的提交，PROGRESS.md 只留本地。额度约 3% 前在 HANDOFF.md 写交接。
