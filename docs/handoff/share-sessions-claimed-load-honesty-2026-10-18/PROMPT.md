立刻 ExitPlanMode，直接执行任务，不要停在计划模式。不要只写计划或问确认——马上改代码、跑验证、开 PR、等 CI 绿、squash 合并后退出。

你是执行 Agent（Kimi / kimi-code/k3 / K3Max）。在 /Users/k/Documents/ZCode/Organize 按 docs/handoff/share-sessions-claimed-load-honesty-2026-10-18/TASK.md 从头做到完成定义。

硬约束：
- 只做分享公开链接「名额占用概览」加载诚实性：新建 apps/web/lib/share/share-sessions-claimed-load.ts（SHARE_SESSIONS_CLAIMED_LOAD_ERROR_HINT、ShareSessionsClaimed、ShareSessionsClaimedLoadOutcome、nextShareSessionsClaimedAfterLoad）+ 单测 ≥5；改 PublicLinkSection 的 loadSessions（claimedLoadError + lastClaimedRef，失败保留上次 claimed）；名额卡片内加提示 + 重试。
- 不要改 Invite / WorkspaceGrants / TransferOwnership、releaseSessions 确认逻辑、API、e2e、globals.css、sidebar 条件入口 hooks；不新增依赖；不做组件渲染测试。
- 每步追加 docs/handoff/share-sessions-claimed-load-honesty-2026-10-18/PROGRESS.md。
- 提交只含本任务业务文件 + 本目录 PROGRESS.md；其它 docs/handoff 保持未跟踪/未暂存。
- 分支 fix/share-sessions-claimed-load-honesty；CI 全绿后 gh pr merge --squash --delete-branch；不 force push、不直推 master。
- 合并后不要再开只改 PROGRESS.md 的文档 PR；最终状态只写本地 PROGRESS.md，然后退出进程。
- git 认证若 osxkeychain 挂起：git -c 'credential.helper=!gh auth git-credential' …
- 不要本地跑 e2e。额度约 3% 或限流则写 HANDOFF.md + PROMPT.md 后退出。

做完后在日志简要汇报：PR 号、合并提交、vitest 数、CI 结果。
