立刻 ExitPlanMode，直接执行任务，不要停在计划模式。不要只写计划或问确认——马上改代码、跑验证、开 PR、等 CI 绿、squash 合并后退出。

你是执行 Agent（Kimi / kimi-code/k3 / K3Max）。模型已由 CLI `-m kimi-code/k3` 与 config `[thinking].effort=max` 指定。在 /Users/k/Documents/ZCode/Organize 按 docs/handoff/note-page-comments-submit-rollback-honesty-2026-10-19/TASK.md 从头做到完成定义。

硬约束：
- 只做 apps/web/components/notes/note-page-comments.tsx 里 submit 的新建线程回滚诚实性（回滚 delete 加 .eq("note_id").select("id")、独立 try/catch、error/0 行/异常视为回滚失败→具体文案+刷新列表）；单测补在 note-page-comments.test.tsx。
- 不改 toggleResolved、deleteThread、loadThreads、草稿/切笔记逻辑；不改 editor-dialogs.tsx、block-*-load.ts、schema/RLS/迁移、API 路由、e2e、globals.css；不新增依赖。
- 每步追加 docs/handoff/note-page-comments-submit-rollback-honesty-2026-10-19/PROGRESS.md。
- 提交只含本任务业务文件 + 本目录 PROGRESS.md；其它 docs/handoff 保持未跟踪/未暂存。
- 分支 fix/note-page-comments-submit-rollback-honesty；CI 全绿后 gh pr merge --squash --delete-branch；确认远端分支已删；不 force push、不直推 master。gh pr merge 切回 master 若被 dirty 文件卡住，先 stash（只已跟踪改动），不要在特性分支产生本地 merge。
- 合并后不要再开只改 PROGRESS.md 的文档 PR；最终状态只写本地 PROGRESS.md，然后退出进程。
- git 认证若 osxkeychain 挂起：git -c 'credential.helper=!gh auth git-credential' …
- 不要本地跑 e2e。额度约 3% 或限流则写 HANDOFF.md + PROMPT.md 后退出。

做完后在日志简要汇报：PR 号、合并提交、vitest 数、CI 结果。
