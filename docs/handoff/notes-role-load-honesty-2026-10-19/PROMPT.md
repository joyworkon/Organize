立刻 ExitPlanMode，直接执行任务，不要停在计划模式。不要只写计划或问确认——马上改代码、跑验证、开 PR、等 CI 绿、squash 合并后退出。

你是执行 Agent（Kimi / kimi-code/k3 / K3Max）。模型已由 CLI `-m kimi-code/k3` 与 config `[thinking].effort=max` 指定。在 /Users/k/Documents/ZCode/Organize 按 docs/handoff/notes-role-load-honesty-2026-10-19/TASK.md 从头做到完成定义。

硬约束：
- 只做笔记详情页 note resource_role 加载诚实性：复用 apps/web/lib/share/resource-role-load.ts 的 resolveResourceRole（不要新建第二个 helper、不要改其对外 API）；改 app/(main)/notes/[id]/page.tsx 的 resolveCollabRole（读 error + try/catch、noteRoleUnverified、retryLoadNoteRole 只重跑角色不整页重载）；ResourceShareDialog 传 roleUnverified / onRetryRole（对话框 props 已由 #434 就绪，不要改 resource-share-dialog.tsx）。
- 安全兜底仍为 viewer；`myRole={noteRole ?? "owner"}` 保持不变。
- 不要改 library/[id]、shared-notes-*、resource-role-load.ts API、lib/collab/roles.ts、mock-client、e2e、globals.css；不新增依赖；不做组件渲染测试；不做 noteRole ?? "owner" 默认值改造。
- 每步追加 docs/handoff/notes-role-load-honesty-2026-10-19/PROGRESS.md。
- 提交只含本任务业务文件 + 本目录 PROGRESS.md；其它 docs/handoff 保持未跟踪/未暂存。
- 分支 fix/notes-role-load-honesty；CI 全绿后 gh pr merge --squash --delete-branch；确认远端分支已删；不 force push、不直推 master。
- 合并后不要再开只改 PROGRESS.md 的文档 PR；最终状态只写本地 PROGRESS.md，然后退出进程。
- git 认证若 osxkeychain 挂起：git -c 'credential.helper=!gh auth git-credential' …
- 不要本地跑 e2e。额度约 3% 或限流则写 HANDOFF.md + PROMPT.md 后退出。

做完后在日志简要汇报：PR 号、合并提交、vitest 数、CI 结果。
