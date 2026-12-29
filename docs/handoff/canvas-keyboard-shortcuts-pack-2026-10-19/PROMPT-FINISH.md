立刻 ExitPlanMode，直接执行。不要进入冗长规划。

你是 Kimi K3Max，接手 Codex 因 ChatGPT usage limit 中断的收尾任务。

任务目录：docs/handoff/canvas-keyboard-shortcuts-pack-2026-10-19/
先读 HANDOFF.md 与 PROGRESS.md。

目标（仅收尾，禁止改产品实现除非 CI 失败必须修测试）：
1. 监控 PR #463（feat/canvas-keyboard-shortcuts-pack，HEAD 应为 d0be702）五项 CI：verify / db-test / sw-e2e / e2e-test / collab-e2e。
2. 全绿后 squash 合并并删分支：`gh pr merge 463 --squash --delete-branch`
3. 切回 master 并 ff-only 同步；未提交文件挡住时先 stash 再恢复。
4. 本地追加 PROGRESS.md（不 git add / 不提交）写明合并结果与 commit。
5. 若 CI 失败：只修测试假设（尤其视口/pan/zoom），普通 push；不 force push；不直推 master；开 PR 后不要再推只改文档/PROGRESS 的提交。
6. 不杀 3000/3200 端口进程；不覆盖 clone。
7. 额度约 3% 前写 HANDOFF.md。

仓库：/Users/k/Documents/ZCode/Organize
完成后在日志末尾明确写：MERGED <sha> 或 FAILED <原因>。
