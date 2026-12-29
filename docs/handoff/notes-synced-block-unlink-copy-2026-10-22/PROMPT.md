你是 Codex。Organize 仓库路径：/Users/k/Documents/ZCode/Organize。立刻开始执行，不要停在计划阶段。

任务：完整阅读并实现 docs/handoff/notes-synced-block-unlink-copy-2026-10-22/TASK.md（笔记同步区块：解除同步 + 复制引用并支持粘贴插入同一 syncedId）。

先读 AGENTS.md、DESIGN.md、docs/ui-change-guide.md、docs/design/page-specs.md 中笔记相关段，以及：
- apps/web/components/editor/extensions/synced-block.tsx
- apps/web/components/editor/extensions/synced-block-client.ts
- apps/web/components/editor/extensions/synced-block-sync.ts（若存在）
- apps/web/components/editor/block-action-menu.tsx、block-shortcuts.ts（duplicate 保留 syncedId 的行为）
- apps/web/e2e/synced-block.spec.ts
- 可参考粘贴守卫：lib/editor/paste-url-embed.ts / tiptap-editor 粘贴路径

## 基线
- 最新 master：`f0f2bdf0def356e80f8aff36cedb2ccc148c96cc`（PR #514 已合）。
- 分支名：`feat/notes-synced-block-unlink-copy`。
- 模型：gpt-6.1-sol（普通笔记 UX）。若同步/协作冲突或粘贴路径反复翻车，写 HANDOFF 建议改派 gpt-6-astra。
- **不要重做**：#506 [[ 链接、#507 画布大纲、#508–#511 日历相关、#509 粘贴 URL、#510 便签、#512 Mermaid、#513 自由形状、#514 重叠折叠。

## 流程与规则
1. 从最新 master 切分支 `feat/notes-synced-block-unlink-copy`（git pull --ff-only；若未提交文件挡住切换，先 `git stash -u`，切好/拉完后再 `git stash pop` 恢复；不要丢 docs/handoff）。
2. 在 docs/handoff/notes-synced-block-unlink-copy-2026-10-22/PROGRESS.md 记录进度与设计决策（**只留本地，不要提交 PROGRESS.md 或其他 handoff 文件**）。
3. 实现 TASK.md 全部目标行为；补纯函数单测 +（建议）组件测 + 至少 1 条 e2e；回归既有 synced-block e2e。
4. 本地验证：tsc、lint（零警告）、vitest；相关 e2e 尽量过。
5. 只提交本任务源码/测试，开 PR（中文标题/描述 OK，先写用户能感受到的变化）。
6. 用 gh 等 CI 五项全绿（verify、db-test、e2e-test、sw-e2e、collab-e2e）后 **squash-merge**，删远程分支，切回 master 并 pull。若切回 master 时有本地改动挡住，先 stash 再 restore。CI 红就修再推。
7. 禁止：force push、直推 master、杀 3000/3200 端口进程、覆盖或重新 clone 仓库、开 PR 后再推只改文档/PROGRESS 的提交。
8. 额度快到约 3% 或无法继续时：先写同目录 HANDOFF.md + RESUME-PROMPT.md（完成/未完成/下一步/分支提交）再停。
9. 结束总结：用户可感变化（先一两句人话）、改动、PR、合并提交、验证、遗留、所用模型（Codex gpt-6.1-sol）。
