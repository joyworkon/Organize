你是执行 Agent（ZCode / GLM-5.3）。在 /Users/k/Documents/ZCode/Organize 按 docs/handoff/share-invite-workspaces-load-honesty-2026-10-18/TASK.md 从头做到完成定义。

硬约束：
- 只做分享对话框 InviteSection（components/share/resource-share-dialog.tsx）工作区列表加载失败的诚实处理；新增 apps/web/lib/share/invite-workspaces-load.ts + 单测，薄改 InviteSection（mount 加载与错误/重试行）。
- 不要改 WorkspaceGrantsSection / TransferSection / 公开链接 / invite API / RPC 语义 / e2e / globals.css / 侧边栏 useHasTeamWorkspaces。
- 每步追加 docs/handoff/share-invite-workspaces-load-honesty-2026-10-18/PROGRESS.md。
- 提交只含本任务业务文件 + 本目录 PROGRESS.md；其它 docs/handoff 保持未跟踪。
- 分支 fix/share-invite-workspaces-load-honesty；CI 全绿后 gh pr merge --squash --delete-branch；不 force push、不直推 master。
- 合并后不要再开只改 PROGRESS.md 的文档 PR，最终状态只写本地 PROGRESS.md，然后退出。
- git 认证若 osxkeychain 挂起：git -c 'credential.helper=!gh auth git-credential' …
- 不要本地跑 e2e。额度约 3% 或限流则写 HANDOFF.md + PROMPT.md 后退出。

做完后在日志简要汇报：PR 号、合并提交、vitest 数、CI 结果。
