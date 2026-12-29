立刻 ExitPlanMode，直接执行任务，不要停在计划模式。不要只写计划或问确认——马上改代码、跑验证、开 PR、等 CI 绿、squash 合并后退出。

你是执行 Agent（Kimi / kimi-code/k3 / K3Max）。模型已由 CLI `-m kimi-code/k3` 与 config `[thinking].effort=max` 指定。在 /Users/k/Documents/ZCode/Organize 按 docs/handoff/spaces-member-names-load-honesty-2026-10-18/TASK.md 从头做到完成定义。

硬约束：
- 只做协作空间管理页成员昵称 / 列表刷新加载诚实性：新建 apps/web/lib/collab/member-names-load.ts（SPACES_MEMBER_NAMES_LOAD_ERROR_MESSAGE、nextMemberProfilesAfterLoad）+ 单测 ≥5；改 use-workspaces.ts（useWorkspaces only）与 spaces/page.tsx。
- user_profiles 失败：保留上次 profiles 快照 + namesLoadError + 重试；不得再把失败伪装成全体「未设置昵称」。主 error 且 workspaces 已有快照：保留列表 + 错误行 + 重试，不得整页只剩错误块。
- 不要改 useHasTeamWorkspaces、分享对话框、Invite/成员写路径、e2e、globals.css；不新增依赖；不做组件渲染测试。
- 每步追加 docs/handoff/spaces-member-names-load-honesty-2026-10-18/PROGRESS.md。
- 提交只含本任务业务文件 + 本目录 PROGRESS.md；其它 docs/handoff 保持未跟踪/未暂存。
- 分支 fix/spaces-member-names-load-honesty；CI 全绿后 gh pr merge --squash --delete-branch；不 force push、不直推 master。
- 合并后不要再开只改 PROGRESS.md 的文档 PR；最终状态只写本地 PROGRESS.md，然后退出进程。
- git 认证若 osxkeychain 挂起：git -c 'credential.helper=!gh auth git-credential' …
- 不要本地跑 e2e。额度约 3% 或限流则写 HANDOFF.md + PROMPT.md 后退出。

做完后在日志简要汇报：PR 号、合并提交、vitest 数、CI 结果。
