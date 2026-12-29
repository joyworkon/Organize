你是执行 Agent（ZCode / GLM-5.3）。在 /Users/k/Documents/ZCode/Organize 按 docs/handoff/memo-conversions-load-honesty-2026-10-18/TASK.md 从头做到完成定义。

硬约束：
- 只做速记页 apps/web/components/library/memos-view.tsx 的 loadConversions：memo_notes / notes 查询失败时不再清空关联状态、不再把已删除关联笔记显示成「打开笔记」。新建 apps/web/lib/memos/conversions.ts（类型 MemoConversion、常量 MEMO_CONVERSIONS_ERROR_HINT、纯函数 buildMemoConversions + resolveMemoConversionsLoad）和 conversions.test.ts（至少 5 个用例）；组件失败时保留上次结果并在列表上方显示提示 + 重试按钮。
- 不要改转笔记 RPC、主列表加载、标签条/深链定位、/api/memos*、lib/memos 下其它文件、其它测试文件、e2e、globals.css；不新增依赖；不做组件渲染测试。
- 每步追加 docs/handoff/memo-conversions-load-honesty-2026-10-18/PROGRESS.md。
- 提交只含本任务业务文件 + 本目录 PROGRESS.md；其它 docs/handoff 保持未跟踪/未暂存。
- 分支 fix/memo-conversions-load-honesty；CI 全绿后 gh pr merge --squash --delete-branch；不 force push、不直推 master。
- 合并后不要再开只改 PROGRESS.md 的文档 PR，最终状态只写本地 PROGRESS.md，然后退出进程。
- git 认证若 osxkeychain 挂起：git -c 'credential.helper=!gh auth git-credential' …
- 不要本地跑 e2e。额度约 3% 或限流则写 HANDOFF.md + PROMPT.md 后退出。

做完后在日志简要汇报：PR 号、合并提交、vitest 数、CI 结果。
