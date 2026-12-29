立刻 ExitPlanMode，直接执行任务，不要停在计划模式。不要只写计划或问确认——马上改代码、跑验证、开 PR、等 CI 绿、squash 合并后退出。

你是执行 Agent（Kimi / kimi-code/k3 / K3Max）。模型已由 CLI `-m kimi-code/k3` 与 config `[thinking].effort=max` 指定。在 /Users/k/Documents/ZCode/Organize 按 docs/handoff/plugins-api-honesty-2026-10-19/TASK.md 从头做到完成定义。

硬约束：
- 只做 apps/web/app/api/plugins/route.ts、apps/web/app/api/plugins/[id]/route.ts 的错误/0 行/非法 JSON 诚实性（用 serverError、非法 JSON 400、空 PATCH 400、0 行 404），以及 apps/web/app/(main)/plugins/page.tsx 里 togglePlugin 对 GET 失败的可读报错；建议抽纯函数到 apps/web/lib/plugin/api-mutation.ts 并补单测。
- 不改 lib/plugin/bootstrap.ts（保持响应形状兼容）、插件运行时、其它 API 路由、schema/RLS/迁移、e2e、globals.css；不新增依赖。
- 每步追加 docs/handoff/plugins-api-honesty-2026-10-19/PROGRESS.md。
- 提交只含本任务业务文件 + 本目录 PROGRESS.md；其它 docs/handoff 保持未跟踪/未暂存。
- 分支 fix/plugins-api-honesty；CI 全绿后 gh pr merge --squash --delete-branch；确认远端分支已删；不 force push、不直推 master。gh pr merge 切回 master 若被 dirty 文件卡住，先 stash（只已跟踪改动），不要在特性分支产生本地 merge。
- 合并后不要再开只改 PROGRESS.md 的文档 PR；最终状态只写本地 PROGRESS.md，然后退出进程。
- git 认证若 osxkeychain 挂起：git -c 'credential.helper=!gh auth git-credential' …
- 不要本地跑 e2e。额度约 3% 或限流则写 HANDOFF.md + PROMPT.md 后退出。

做完后在日志简要汇报：PR 号、合并提交、vitest 数、CI 结果。
