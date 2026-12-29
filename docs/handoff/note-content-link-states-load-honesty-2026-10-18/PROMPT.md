立刻 ExitPlanMode，直接执行任务，不要停在计划模式。不要只写计划或问确认——马上改代码、跑验证、开 PR、等 CI 绿、squash 合并后退出。

你是执行 Agent（Kimi / kimi-code/k3 / K3Max）。模型已由 CLI `-m kimi-code/k3` 与 config `[thinking].effort=max` 指定。在 /Users/k/Documents/ZCode/Organize 按 docs/handoff/note-content-link-states-load-honesty-2026-10-18/TASK.md 从头做到完成定义。

硬约束：
- 只做笔记正文内链目标状态（RPC get_note_content_link_states）加载诚实性：新建 apps/web/lib/notes/content-link-states-load.ts（NOTE_CONTENT_LINK_STATES_LOAD_ERROR_MESSAGE、nextContentLinkStatesAfterLoad）+ 单测 ≥5；改 notes/[id]/page.tsx（失败保留 previous map、loadError、重试；无内链清空；编辑器上方 alert+重试）。
- 不要改 internal-link-state 装饰算法、RPC/mock 合同、保存/协作、页评、globals.css、e2e；不新增依赖；不做组件渲染测试。
- 每步追加 docs/handoff/note-content-link-states-load-honesty-2026-10-18/PROGRESS.md。
- 提交只含本任务业务文件 + 本目录 PROGRESS.md；其它 docs/handoff 保持未跟踪/未暂存。
- 分支 fix/note-content-link-states-load-honesty；CI 全绿后 gh pr merge --squash --delete-branch；不 force push、不直推 master。
- 合并后不要再开只改 PROGRESS.md 的文档 PR；最终状态只写本地 PROGRESS.md，然后退出进程。
- git 认证若 osxkeychain 挂起：git -c 'credential.helper=!gh auth git-credential' …
- 不要本地跑 e2e。额度约 3% 或限流则写 HANDOFF.md + PROMPT.md 后退出。

做完后在日志简要汇报：PR 号、合并提交、vitest 数、CI 结果。
