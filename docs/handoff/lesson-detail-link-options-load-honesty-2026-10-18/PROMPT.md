你是执行 Agent（ZCode / GLM-5.3）。在 /Users/k/Documents/ZCode/Organize 按 docs/handoff/lesson-detail-link-options-load-honesty-2026-10-18/TASK.md 从头做到完成定义。

硬约束：
- 只做复盘详情页（apps/web/app/(main)/lessons/[id]/page.tsx）「关联任务/阅读/笔记」三个选项列表加载失败的诚实处理；新增 apps/web/lib/lessons/detail-link-options.ts + 单测，薄改该页面。
- 不要改 detail-tags.ts / 标签保存 / 关联条目补取（linkedTask 等 .single()）/ missing 判定 / 复盘列表 / list-load.ts / TagSelector / e2e / globals.css。新建态 loadOptions 只修 tasks/readings/notes 三路，不动 setAllTags。
- 每步追加 docs/handoff/lesson-detail-link-options-load-honesty-2026-10-18/PROGRESS.md。
- 提交只含本任务业务文件 + 本目录 PROGRESS.md；其它 docs/handoff 保持未跟踪/未暂存。
- 分支 fix/lesson-detail-link-options-load-honesty；CI 全绿后 gh pr merge --squash --delete-branch；不 force push、不直推 master。
- 合并后不要再开只改 PROGRESS.md 的文档 PR，最终状态只写本地 PROGRESS.md，然后退出进程。
- git 认证若 osxkeychain 挂起：git -c 'credential.helper=!gh auth git-credential' …
- 不要本地跑 e2e。额度约 3% 或限流则写 HANDOFF.md + PROMPT.md 后退出。

做完后在日志简要汇报：PR 号、合并提交、vitest 数、CI 结果。
