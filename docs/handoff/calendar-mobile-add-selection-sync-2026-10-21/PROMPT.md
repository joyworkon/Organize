你在 /Users/k/Documents/ZCode/Organize 仓库工作。任务：docs/handoff/calendar-mobile-add-selection-sync-2026-10-21/TASK.md（先完整阅读，并读 docs/design/migration-plan.md 视觉/统一性章节、docs/design/tokens.json、docs/design/page-specs.md 中日历相关部分）。

执行步骤：
1. 从最新 master 切分支 feat/calendar-mobile-add-selection-sync（git pull --ff-only；若有未提交文件挡住，先 git stash push -u -m "relay-wip"，结束后恢复）。docs/handoff 的本地改动不要提交。
2. 勘察 quick-add.tsx、mobile-navigation.tsx、mobile.ts、calendar/page.tsx、task-month-view.tsx、calendar-mobile-month.tsx、calendar-agenda.ts 里「添加」与 selectedDate 路径，在本地 docs/handoff/calendar-mobile-add-selection-sync-2026-10-21/PROGRESS.md 记录设计决策（PROGRESS.md 只留本地，不提交）。
3. 实现 TASK.md 的目标行为 A–D，补单测/组件测，必要时补 390 宽 e2e。
4. 本地验证：apps/web 下 tsc --noEmit、lint（零警告）、vitest（至少改动相关 + 不引入失败）、相关 e2e。
5. 提交产品代码与测试、push 分支、开 PR（描述先写用户能感受到的变化，再写技术细节、视觉变化与测试）。用 gh 盯 CI，五项（verify、db-test、e2e-test、sw-e2e、collab-e2e）全绿后 squash 合并并删除分支，切回 master 并 pull --ff-only 同步。

约束：
- 只用现有设计 token 和共享组件，不引入新 UI 库；不改 blockId/document JSON/revision/队列/角色 RPC/ydoc 保存顺序；不新增后端 RPC；不在编辑器/画布祖先加 transform/contain；保持现有 e2e 选择器（必要时同步改测试）。
- 不 force push、不直推 master；不杀 3000/3200 端口上的进程；不覆盖/重新 clone 仓库；开 PR 后不要再推只改文档/PROGRESS 的提交。
- 如果额度剩约 3% 或遇到 usage/rate limit，立刻在 docs/handoff/calendar-mobile-add-selection-sync-2026-10-21/HANDOFF.md 写清进度、分支、未完成项、下一步，然后停止。
- 若任务明显比预期难、反复失败，写 HANDOFF.md 说明，建议换更强模型（gpt-6-astra）。
完成后输出简短中文总结：用户可感变化、PR 链接、合并提交、验证结果、遗留问题、所用模型（gpt-6.1-sol）。
