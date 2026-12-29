你是执行 Agent（ZCode / GLM-5.3）。在 /Users/k/Documents/ZCode/Organize 按 docs/handoff/add-to-canvas-load-honesty-2026-10-18/TASK.md 从头做到完成定义。

硬约束：
- 只做「添加到画布」对话框对 listCanvases 失败的诚实处理；复用 apps/web/lib/canvas/list-load.ts，不要新建平行纯函数，不要改 repository / canvas 列表页 / getCanvas·boards 路径。
- 每步追加 docs/handoff/add-to-canvas-load-honesty-2026-10-18/PROGRESS.md。
- 提交只含本任务业务文件 + 本目录 PROGRESS.md；其它 docs/handoff 保持未跟踪。
- 分支 fix/add-to-canvas-load-honesty；CI 全绿后 gh pr merge --squash --delete-branch；不 force push、不直推 master。
- git 认证若 osxkeychain 挂起：git -c 'credential.helper=!gh auth git-credential' …
- 不要本地跑 e2e。额度约 3% 或限流则写 HANDOFF.md + PROMPT.md 后退出。

做完后在日志简要汇报：PR 号、合并提交、vitest 数、CI 结果。
