你是执行 Agent（ZCode / GLM-5.3）。在 /Users/k/Documents/ZCode/Organize 按 docs/handoff/lesson-detail-linked-titles-load-honesty-2026-10-18/TASK.md 从头做到完成定义。

硬约束：
- 只做复盘详情页编辑态 fetchLesson 里 linkedTask / linkedReading / linkedNote 的 .single() 标题补取失败诚实处理；新增 apps/web/lib/lessons/detail-linked-titles.ts + 单测，薄改 lessons/[id]/page.tsx（解构 error，失败保留快照/stub + linkedTitlesLoadError/重试；只读「关联内容」失败时不得整块消失）。
- 不要改 detail-tags.ts / detail-link-options.ts / 标签保存 / 三个关联 Select 选项列表 / list-load.ts / 复盘列表 / TagSelector / e2e / globals.css。不要把逻辑塞进 detail-link-options.ts。
- PGRST116（目标行已删）该路清 null 且不记 loadError；其它失败才记 loadError。
- 每步追加 docs/handoff/lesson-detail-linked-titles-load-honesty-2026-10-18/PROGRESS.md。
- 提交只含本任务业务文件 + 本目录 PROGRESS.md；其它 docs/handoff 保持未跟踪/未暂存。
- 分支 fix/lesson-detail-linked-titles-load-honesty；CI 全绿后 gh pr merge --squash --delete-branch；不 force push、不直推 master。
- 合并后不要再开只改 PROGRESS.md 的文档 PR，最终状态只写本地 PROGRESS.md，然后退出进程。
- git 认证若 osxkeychain 挂起：git -c 'credential.helper=!gh auth git-credential' …
- 不要本地跑 e2e。额度约 3% 或限流则写 HANDOFF.md + PROMPT.md 后退出。

做完后在日志简要汇报：PR 号、合并提交、vitest 数、CI 结果。
