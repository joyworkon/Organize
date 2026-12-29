立刻 ExitPlanMode，直接执行任务，不要停在计划模式。不要只写计划或问确认——马上改代码、跑验证、开 PR、等 CI 绿、squash 合并后退出。

你是执行 Agent（Kimi / kimi-code/k3 / K3Max）。模型已由 CLI `-m kimi-code/k3` 与 config `[thinking].effort=max` 指定。在 /Users/k/Documents/ZCode/Organize 按 docs/handoff/task-repository-load-honesty-2026-10-18/TASK.md 从头做到完成定义。

硬约束：
- 只做任务仓库 useTaskRepository 加载诚实性：新建 apps/web/lib/tasks/repository-load.ts（TASK_REPOSITORY_LOAD_ERROR_MESSAGE、TaskRepositoryLoadPlan、nextTaskRepositoryAfterLoad）+ 单测 ≥5；改 repository.ts 的 fetchAll 检查 tasks/task_lists 的 error（失败保留上次 tasks/lists，导出 loadError）；task-navigation-menu 失败不再显示「还没有清单」假空（提示+重试）；sidebar 待办展开区 loadError 时提示+重试。
- 不要改 tasks/page.tsx、workspace.ts、TaskSidebar 内部（优先 sidebar 外包提示）、CRUD/离线队列、e2e、API、globals.css；不新增依赖；不做组件渲染测试。次要查询（tags/trashed）失败不阻塞主列表。成功 empty 仍「还没有清单」。
- 每步追加 docs/handoff/task-repository-load-honesty-2026-10-18/PROGRESS.md。
- 提交只含本任务业务文件 + 本目录 PROGRESS.md；其它 docs/handoff 保持未跟踪/未暂存。
- 分支 fix/task-repository-load-honesty；CI 全绿后 gh pr merge --squash --delete-branch；不 force push、不直推 master。
- 合并后不要再开只改 PROGRESS.md 的文档 PR；最终状态只写本地 PROGRESS.md，然后退出进程。
- git 认证若 osxkeychain 挂起：git -c 'credential.helper=!gh auth git-credential' …
- 不要本地跑 e2e。额度约 3% 或限流则写 HANDOFF.md + PROMPT.md 后退出。

做完后在日志简要汇报：PR 号、合并提交、vitest 数、CI 结果。
