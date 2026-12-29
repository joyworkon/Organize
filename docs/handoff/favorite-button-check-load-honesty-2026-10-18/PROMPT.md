你是执行 Agent（ZCode / GLM-5.3）。在 /Users/k/Documents/ZCode/Organize 按 docs/handoff/favorite-button-check-load-honesty-2026-10-18/TASK.md 从头做到完成定义。

硬约束：
- 只做收藏按钮 apps/web/components/favorite-button.tsx：favorites 查询失败时不再伪装成「未收藏」。新建 apps/web/lib/favorites/favorite-check.ts（常量 FAVORITE_CHECK_ERROR_TITLE + 纯函数 resolveFavoriteCheck）和 favorite-check.test.ts（至少 4 个用例）；组件失败态 title/aria-label 显示错误文字，点击只重试读取、不 insert/delete。
- 不要改任何调用方页面、task-card.tsx、app/(main)/favorites/*、notes/[id]/page.test.tsx、e2e、globals.css；不新增依赖；不做组件渲染测试。
- 每步追加 docs/handoff/favorite-button-check-load-honesty-2026-10-18/PROGRESS.md。
- 提交只含本任务业务文件 + 本目录 PROGRESS.md；其它 docs/handoff 保持未跟踪/未暂存。
- 分支 fix/favorite-button-check-load-honesty；CI 全绿后 gh pr merge --squash --delete-branch；不 force push、不直推 master。
- 合并后不要再开只改 PROGRESS.md 的文档 PR，最终状态只写本地 PROGRESS.md，然后退出进程。
- git 认证若 osxkeychain 挂起：git -c 'credential.helper=!gh auth git-credential' …
- 不要本地跑 e2e。额度约 3% 或限流则写 HANDOFF.md + PROMPT.md 后退出。

做完后在日志简要汇报：PR 号、合并提交、vitest 数、CI 结果。
