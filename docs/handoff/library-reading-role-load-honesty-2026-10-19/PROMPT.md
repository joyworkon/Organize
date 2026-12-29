立刻 ExitPlanMode，直接执行任务，不要停在计划模式。不要只写计划或问确认——马上改代码、跑验证、开 PR、等 CI 绿、squash 合并后退出。

你是执行 Agent（Kimi / kimi-code/k3 / K3Max）。模型已由 CLI `-m kimi-code/k3` 与 config `[thinking].effort=max` 指定。在 /Users/k/Documents/ZCode/Organize 按 docs/handoff/library-reading-role-load-honesty-2026-10-19/TASK.md 从头做到完成定义。

硬约束：
- 只做文章详情页 reading_item resource_role 加载诚实性：新建 apps/web/lib/share/resource-role-load.ts（RESOURCE_ROLE_LOAD_ERROR_MESSAGE、resolveResourceRole）+ 单测 ≥5；改 app/(main)/library/[id]/page.tsx 的角色判定 effect（读 error + try/catch、readingRoleUnverified、重试计数、retryLoadReadingRole）；ResourceShareDialog 新增可选 roleUnverified / onRetryRole，为真时 role="alert" 提示 + 重试，为假时渲染不变。
- 安全兜底仍为 viewer；`myRole={readingRole ?? "owner"}` 保持不变。
- 不要改 notes/[id]、shared-notes-role-load.ts、use-shared-notes.ts、lib/collab/roles.ts、mock-client、e2e、globals.css；不新增依赖；不做组件渲染测试。
- 每步追加 docs/handoff/library-reading-role-load-honesty-2026-10-19/PROGRESS.md。
- 提交只含本任务业务文件 + 本目录 PROGRESS.md；其它 docs/handoff 保持未跟踪/未暂存。
- 分支 fix/library-reading-role-load-honesty；CI 全绿后 gh pr merge --squash --delete-branch；确认远端分支已删；不 force push、不直推 master。
- 合并后不要再开只改 PROGRESS.md 的文档 PR；最终状态只写本地 PROGRESS.md，然后退出进程。
- git 认证若 osxkeychain 挂起：git -c 'credential.helper=!gh auth git-credential' …
- 不要本地跑 e2e。额度约 3% 或限流则写 HANDOFF.md + PROMPT.md 后退出。

做完后在日志简要汇报：PR 号、合并提交、vitest 数、CI 结果。
