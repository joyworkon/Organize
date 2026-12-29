立刻 ExitPlanMode，直接执行任务，不要停在计划模式。不要只写计划或问确认——马上改代码、跑验证、开 PR、等 CI 绿、squash 合并后退出。

你是执行 Agent（Kimi / kimi-code/k3 / K3Max）。模型已由 CLI `-m kimi-code/k3` 与 config `[thinking].effort=max` 指定。在 /Users/k/Documents/ZCode/Organize 按 docs/handoff/resource-tag-mutation-honesty-2026-10-19/TASK.md 从头做到完成定义。

硬约束：
- 只做 apps/web/components/tags/use-tags.ts 里 addTag（!res.ok / 缺 tag_id / 异常 / mock 失败 → 回滚乐观标签 + toast）和 removeTag（检查 res.ok、mock 路径检查 error，失败 → 回滚 + toast、不更新 lastSuccessRef）的写诚实性；建议抽纯函数到 apps/web/lib/tags/resource-tag-mutation.ts 并补单测。
- 不改 refresh/加载逻辑、resource-tags-load.ts、mockResolveAndLink 内部查找、标签 API 路由、调用方 UI；不改 schema/RLS/迁移、e2e、globals.css；不新增依赖。
- 每步追加 docs/handoff/resource-tag-mutation-honesty-2026-10-19/PROGRESS.md。
- 提交只含本任务业务文件 + 本目录 PROGRESS.md；其它 docs/handoff 保持未跟踪/未暂存。
- 分支 fix/resource-tag-mutation-honesty；CI 全绿后 gh pr merge --squash --delete-branch；确认远端分支已删；不 force push、不直推 master。gh pr merge 切回 master 若被 dirty 文件卡住，先 stash（只已跟踪改动），不要在特性分支产生本地 merge。
- 合并后不要再开只改 PROGRESS.md 的文档 PR；最终状态只写本地 PROGRESS.md，然后退出进程。
- git 认证若 osxkeychain 挂起：git -c 'credential.helper=!gh auth git-credential' …
- 不要本地跑 e2e。额度约 3% 或限流则写 HANDOFF.md + PROMPT.md 后退出。

做完后在日志简要汇报：PR 号、合并提交、vitest 数、CI 结果。
