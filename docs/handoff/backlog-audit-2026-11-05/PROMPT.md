你是 Codex gpt-6-astra。这是一次**只读盘点任务**：不改任何源码、不切分支、不提交、不开 PR、不启动/杀开发服务器。只允许新建 docs/handoff/backlog-audit-2026-11-05/REPORT.md（边做边存盘）。

目标：Kode 想知道 Organize 项目「还有哪些没做」「还有哪些可以优化」，之后会交给 ZCode（GLM-5.3-Flash 免费套餐）按清单接着做，所以清单必须**可直接执行**。

请读 docs/ROADMAP.md、docs/organize-roadmap-and-agent-tasks.md、docs/agent-workboard.md、DESIGN.md、docs/ui-change-guide.md、docs/handoff/ 近期各任务的 HANDOFF/PROGRESS 里的遗留项、TODO/FIXME、以及代码本身（笔记、构思画布、日历、任务、资料库等），并用 `git log` 了解最近 #516–#528 做了什么，避免把已完成的当成未做。master 当前 2f9d0b1。

输出（中文，先「一页结论」）：
1. 未做功能清单：来自路线图的未完成项（P3-01 Web/PWA 提醒闭环、P4-02 Android、X2 桌面发布、X3 移动发布、X6 多人协作、X7 语义 AI 等）和你在代码里发现的明显缺口。每项标注：用户能感受到的变化、规模（S/M/L）、风险、是否适合免费小模型（GLM-5.3-Flash）独立完成、依赖。
2. 可优化项：体验（笔记/画布/日历三个重点，界面统一性）、性能（如侧栏常驻查询）、代码质量/测试缺口、可访问性、已知的备份缺口（任务导出缺日程字段 schedule_start_at/end_at/all_day/timezone/recurrence_rule；画布恢复后来源 ID 未重映射；note_groups 不在 v9 备份里）等，同样标注规模和风险。
3. 推荐的执行顺序：给 ZCode Flash 的任务队列，前 8 项要写成「一个 PR 一件事」的粒度，每项一句验收标准，并标出不能让它碰的高风险区（权限/RPC、revision/CAS、ydoc 保存顺序、迁移）。
4. 标注哪些是读代码确认的、哪些是推测。
结束时终端输出 10 行以内摘要。
