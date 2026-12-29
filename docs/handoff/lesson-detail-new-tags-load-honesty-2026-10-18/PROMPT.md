你是执行 Agent（ZCode / GLM-5.3）。在 /Users/k/Documents/ZCode/Organize 按 docs/handoff/lesson-detail-new-tags-load-honesty-2026-10-18/TASK.md 从头做到完成定义。

硬约束：
- 只做复盘详情页「新建」态 loadNewOptions 里 tags 全量查询失败诚实处理：在 apps/web/lib/lessons/detail-tags.ts 新增 nextAllTagsAfterLoad + 单测，薄改 lessons/[id]/page.tsx（解构 tags error，失败保留 allTags 快照 + tagsLoadError；重试按钮 isNew 时调 loadNewOptions；新建错误文案不要写「不会改动已有标签」）。
- 不要改 detail-link-options.ts / detail-linked-titles.ts / list-load.ts / TagSelector / 复盘列表 / 编辑态 fetchLesson 标签主路径 / e2e / globals.css。不要新建第三个 tags 文件。
- 不要用 resolveLessonTagsAfterLoad 伪造空 lesson_tags 来处理新建态。
- 每步追加 docs/handoff/lesson-detail-new-tags-load-honesty-2026-10-18/PROGRESS.md。
- 提交只含本任务业务文件 + 本目录 PROGRESS.md；其它 docs/handoff 保持未跟踪/未暂存。
- 分支 fix/lesson-detail-new-tags-load-honesty；CI 全绿后 gh pr merge --squash --delete-branch；不 force push、不直推 master。
- 合并后不要再开只改 PROGRESS.md 的文档 PR，最终状态只写本地 PROGRESS.md，然后退出进程。
- git 认证若 osxkeychain 挂起：git -c 'credential.helper=!gh auth git-credential' …
- 不要本地跑 e2e。额度约 3% 或限流则写 HANDOFF.md + PROMPT.md 后退出。

做完后在日志简要汇报：PR 号、合并提交、vitest 数、CI 结果。
