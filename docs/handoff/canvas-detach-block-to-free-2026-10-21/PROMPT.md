你是 Organize 仓库的执行 Agent。立刻执行，不要只做计划。

仓库：/Users/k/Documents/ZCode/Organize
任务说明：docs/handoff/canvas-detach-block-to-free-2026-10-21/TASK.md
进度：docs/handoff/canvas-detach-block-to-free-2026-10-21/PROGRESS.md（只留本地，不要提交）

目标：给构思画布版面里的文本/图片模块补上「转为自由定位」，与已有自由元素「移入区块…」对称。用户能从属性栏和右键一键抽出为可拖自由元素，一次撤销。

要求：
1. 先 `git checkout master && git pull --ff-only`，从最新 master 建分支 `feat/canvas-detach-block-to-free`。
2. 按 TASK.md 实现 `detachBlockToFree`（及可选多选批量）、属性栏按钮、右键菜单项、单测；复用 scene 世界坐标与现有 Button/toast。
3. 本地验证：在 apps/web 跑 tsc --noEmit、lint、相关 vitest（commands/context-menu 等）；需要时补 e2e。
4. 只提交产品代码与测试，不要提交 docs/handoff 或 PROGRESS。
5. push 后开 PR；等待 CI 五项全部成功：verify、db-test、e2e-test、sw-e2e、collab-e2e；再 squash 合并。不 force push、不直推 master。
6. 开 PR 后不要再推只改文档/PROGRESS 的提交。
7. 不要杀 3000/3200 端口进程；不要覆盖整个 clone。
8. 合并后切回 master 并 pull；若被未提交文件挡住先 stash 再恢复。删本地/远程特性分支。
9. 额度约 3% 或撞限流前写 HANDOFF.md / RESUME-PROMPT.md 并停手。
10. 完成时在 PROGRESS.md 记录：用户能感受到的变化、PR 链接、合并提交、验证结果、所用模型、遗留。

模型：gpt-6.1-sol。若实现中发现空列清理/多选事务反复翻车，写交接建议换 gpt-6-astra。
