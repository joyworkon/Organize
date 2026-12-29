你是执行 Agent（ZCode / GLM-5.3）。在 /Users/k/Documents/ZCode/Organize 按 docs/handoff/task-note-checklist-load-honesty-2026-10-18/TASK.md 从头做到完成定义。

硬约束：
- 只做任务详情页 app/(main)/tasks/[id]/page.tsx 的 handleOpenNote：task_checklists 查询失败时不再静默建出缺子任务的便签。在 apps/web/lib/tasks/note-prefill.ts 新增常量 TASK_NOTE_CHECKLIST_LOAD_ERROR_MESSAGE 与纯函数 resolveTaskNoteChecklistLoad + 单测（写进 note-prefill.test.ts），页面失败时 toast 报错并 return（不 insert、不关联、不导航）。
- 不要改 buildTaskNoteContent 既有语义、task-inline-detail.tsx、note-link.ts、atomic-update.ts、task-detail-load.ts、其它 handler、e2e、globals.css。不要新建文件。
- 每步追加 docs/handoff/task-note-checklist-load-honesty-2026-10-18/PROGRESS.md。
- 提交只含本任务业务文件 + 本目录 PROGRESS.md；其它 docs/handoff 保持未跟踪/未暂存。
- 分支 fix/task-note-checklist-load-honesty；CI 全绿后 gh pr merge --squash --delete-branch；不 force push、不直推 master。
- 合并后不要再开只改 PROGRESS.md 的文档 PR，最终状态只写本地 PROGRESS.md，然后退出进程。
- git 认证若 osxkeychain 挂起：git -c 'credential.helper=!gh auth git-credential' …
- 不要本地跑 e2e。额度约 3% 或限流则写 HANDOFF.md + PROMPT.md 后退出。

做完后在日志简要汇报：PR 号、合并提交、vitest 数、CI 结果。
