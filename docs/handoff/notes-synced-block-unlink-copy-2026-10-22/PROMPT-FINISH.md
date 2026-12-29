立刻执行，不要计划模式。你在续做 Organize 任务 notes-synced-block-unlink-copy 的收尾。

仓库：/Users/k/Documents/ZCode/Organize
PR：https://github.com/joyworkon/Organize/pull/515
分支：feat/notes-synced-block-unlink-copy @ 9dce2c0（功能已完成并推送）
交接：docs/handoff/notes-synced-block-unlink-copy-2026-10-22/HANDOFF.md

只做收尾：
1. 读 HANDOFF.md / PROGRESS.md。
2. 用 gh 盯 PR #515 的 CI：verify、db-test、e2e-test、sw-e2e、collab-e2e 必须全绿。
3. 全绿后：`gh pr merge 515 --squash --delete-branch`（不 force push、不直推 master）。
4. 切回 master 并 `git pull --ff-only`；若被未提交 handoff 文件挡住，先 `git stash -u`，pull 后再 `git stash pop`。
5. 更新 docs/handoff/notes-synced-block-unlink-copy-2026-10-22/PROGRESS.md 写明已合并与 merge commit；PROGRESS 只留本地，不要再推只改文档的提交。
6. 若 CI 失败：只修导致失败的问题，再推（非 force），继续等绿后合并。不要开新功能。
7. 不杀 3000/3200 端口进程；不覆盖 clone；不杀 ChatGPT/Codex 桌面 App。

完成后在 PROGRESS 写「已 squash 合并」和 commit SHA，然后退出。
