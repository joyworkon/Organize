立刻 ExitPlanMode，直接执行任务，不要停在计划模式。不要只写计划或问确认——马上改代码、跑验证、开 PR、等 CI 绿、squash 合并后退出。

你是执行 Agent（Kimi / kimi-code/k3 / K3Max）。模型已由 CLI `-m kimi-code/k3` 与 config `[thinking].effort=max` 指定。在 /Users/k/Documents/ZCode/Organize 按 docs/handoff/reading-highlight-references-load-honesty-2026-10-18/TASK.md 从头做到完成定义。

硬约束：
- 只做稍后读正文页高亮引用状态（RPC get_highlight_reference_states）加载诚实性：新建 apps/web/lib/reading/highlight-references-load.ts（READING_HIGHLIGHT_REFERENCES_LOAD_ERROR_MESSAGE、nextHighlightReferencesAfterLoad）+ 单测 ≥5；改 library/[id]/page.tsx 的 loadHighlightReferences（失败保留本篇 map 快照、loadError、重试；切篇清空）；薄改 highlights-panel.tsx（referencesLoadError alert + 重试；已转换高亮在失败时不要永久「检查中」）。
- 不要改高亮列表 #421、下一篇推荐 #422、转换 RPC 业务语义、globals.css、e2e；不新增依赖；不做组件渲染测试。
- 每步追加 docs/handoff/reading-highlight-references-load-honesty-2026-10-18/PROGRESS.md。
- 提交只含本任务业务文件 + 本目录 PROGRESS.md；其它 docs/handoff 保持未跟踪/未暂存。
- 分支 fix/reading-highlight-references-load-honesty；CI 全绿后 gh pr merge --squash --delete-branch；不 force push、不直推 master。
- 合并后不要再开只改 PROGRESS.md 的文档 PR；最终状态只写本地 PROGRESS.md，然后退出进程。
- git 认证若 osxkeychain 挂起：git -c 'credential.helper=!gh auth git-credential' …
- 不要本地跑 e2e。额度约 3% 或限流则写 HANDOFF.md + PROMPT.md 后退出。

做完后在日志简要汇报：PR 号、合并提交、vitest 数、CI 结果。
