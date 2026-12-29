立刻执行 docs/handoff/canvas-preview-board-tour-2026-10-21/TASK.md，不要只做计划。

你是 ZCode（GLM-5.3）。仓库 /Users/k/Documents/ZCode/Organize。先 git pull master，建分支 feat/canvas-preview-board-tour。

目标：构思画布「预览」变成可按页演示——进入预览适合当前页、←→/Space 翻页并适合该页、显示「第 N/M 页」指示条与上一页/下一页按钮；Esc 退出。复用现有 fitSelection/togglePreview；不改 CAS/文档模型/命中测试。

按 TASK 实现 + 单测 + e2e。本地跑：pnpm --filter @organize/web exec tsc --noEmit、lint、vitest（相关）、playwright 相关 e2e。通过后开 PR，等 CI 五项（verify、db-test、e2e-test、sw-e2e、collab-e2e）全绿后 squash 合并。不 force push、不直推 master。不杀 3000/3200 端口。不覆盖 clone。开 PR 后不要再推只改文档/PROGRESS 的提交。PROGRESS.md 只留本地（docs/handoff/canvas-preview-board-tour-2026-10-21/PROGRESS.md）。合并切 master 若被未提交 handoff 挡住先 stash 再恢复。额度紧时写 HANDOFF.md + RESUME-PROMPT.md。

完成时在 PROGRESS 写：用户能感受到的变化、改动摘要、PR 链接、合并 commit、验证结果、遗留。
