你是执行 Agent（ZCode / GLM-5.3）。在 /Users/k/Documents/ZCode/Organize 按 docs/handoff/memos-secondary-load-honesty-2026-10-18/TASK.md 从头做到完成定义。

硬约束：
- 只做速记页（components/library/memos-view.tsx）标签计数降级与 ?memo= 深链补取失败的诚实处理；新增 apps/web/lib/memos/tag-counts.ts + 单测，薄改 memos-view.tsx。
- 不要改 /api/memos* 路由 / lib/memos/tags.ts / 主列表加载·加载更多·保存·编辑·删除·转笔记逻辑 / e2e / globals.css。
- 每步追加 docs/handoff/memos-secondary-load-honesty-2026-10-18/PROGRESS.md。
- 提交只含本任务业务文件 + 本目录 PROGRESS.md；其它 docs/handoff 保持未跟踪。
- 分支 fix/memos-secondary-load-honesty；CI 全绿后 gh pr merge --squash --delete-branch；不 force push、不直推 master。
- git 认证若 osxkeychain 挂起：git -c 'credential.helper=!gh auth git-credential' …
- 不要本地跑 e2e。额度约 3% 或限流则写 HANDOFF.md + PROMPT.md 后退出。

做完后在日志简要汇报：PR 号、合并提交、vitest 数、CI 结果。
