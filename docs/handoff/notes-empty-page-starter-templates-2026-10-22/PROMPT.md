你是 Kimi K3Max。

你是 Organize 仓库（/Users/k/Documents/ZCode/Organize）的执行 Agent。立刻 ExitPlanMode（若在计划模式），直接开始执行，不要只做计划。

任务：完整阅读并实现 docs/handoff/notes-empty-page-starter-templates-2026-10-22/TASK.md（笔记：空白页「快速开始」起步模板）。先读 AGENTS.md、DESIGN.md、docs/ui-change-guide.md，以及 apps/web/app/(main)/notes/[id]/page.tsx、apps/web/lib/notes/empty-note.ts、apps/web/lib/reading/reading-note.ts、apps/web/components/editor/editor-extensions.ts、apps/web/components/notes/note-page-menu.tsx 和现有 apps/web/e2e/note-templates.spec.ts、notes-*.spec.ts 再动手。

流程与规则：
1. 从最新 master 切分支 `feat/notes-empty-page-starter-templates`（若 master 被未提交文件挡住，先 git stash -u，切好后 git stash pop 恢复；不要丢弃工作区里已有的 docs/handoff 改动）。
2. 在 docs/handoff/notes-empty-page-starter-templates-2026-10-22/PROGRESS.md 记录进度（只留本地，不要提交 PROGRESS.md 或其他 handoff 文件）。
3. 本地验证：tsc、lint、vitest 全过；新增/相关笔记 e2e 过。
4. 只提交本任务相关文件，开 PR（中文标题/描述，写清用户能看到的视觉与交互变化）。
5. 用 gh 等待 CI 五项（verify、db-test、e2e-test、sw-e2e、collab-e2e）全部绿后再 squash 合并，删除分支，切回 master 并 pull 同步（被未提交文件挡住先 stash 再恢复）。CI 失败就修复后再推。
6. 禁止：force push、直推 master、杀 3000/3200 端口进程、覆盖或重新 clone 仓库、开 PR 后再推只改文档/PROGRESS 的提交。
7. 额度快用完（约 3%）或遇到无法解决的阻塞时，先在同目录写 HANDOFF.md（已完成什么、未完成什么、下一步、分支/提交状态）+ RESUME-PROMPT.md，再停止。
8. 结束时输出总结：用户可感变化（先写一两句人话）、改动、PR 链接、合并提交、验证结果、遗留问题、所用模型（Kimi K3Max）。
