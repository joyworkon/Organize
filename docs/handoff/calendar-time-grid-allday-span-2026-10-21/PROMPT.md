立刻开始执行，不要空转规划太久。先完整阅读 docs/handoff/calendar-time-grid-allday-span-2026-10-21/TASK.md，再读 docs/design/tokens.json、docs/design/page-specs.md 日历相关、以及 task-month-view.tsx 里 TimeGridView 全天行与 layoutWeekSegments。

你是 ZCode（GLM-5.3）。仓库 /Users/k/Documents/ZCode/Organize。基线 master 应为 8558abe（feat canvas 预览翻页已合并）。

执行步骤：
1. git fetch && git checkout master && git pull --ff-only；若有未提交文件挡住，先 git stash（含 untracked 如需要），建分支 feat/calendar-time-grid-allday-span。结束后恢复 stash。
2. 按 TASK.md 实现：日/周 TimeGridView 全天行把跨天/全天任务画成连续横条（对齐月视图 continuesBefore/After），保留拖拽改日、全天↔定时转换、勾选、peek、右键菜单、快速新建预览与 e2e 选择器。倒数日仍按日 chip。手机周议程列表不改结构。
3. 设计决策写在本地 docs/handoff/calendar-time-grid-allday-span-2026-10-21/PROGRESS.md（只留本地，不提交）。
4. 补纯函数单测 + 必要组件/pointer 测 + 相关 e2e。
5. 本地验证：pnpm --filter @organize/web exec tsc --noEmit；lint（零警告）；vitest（至少相关，尽量全量）；相关 playwright e2e。
6. 提交、push、用 gh 开 PR（描述先写用户能感受到的变化，再写技术细节与测试）。盯 CI 五项（verify、db-test、e2e-test、sw-e2e、collab-e2e）全绿后 squash 合并并删除远程分支；切回 master 并 pull 同步。合并后若未提交 handoff 挡住 checkout，stash 再恢复。

约束：
- 只用现有设计 token 和共享组件，不引入新 UI 库；不改 blockId/document JSON/revision/队列/角色 RPC/ydoc 保存顺序；不新增后端 RPC；不在编辑器/画布祖先加 transform/contain；保持现有 e2e 选择器（必要时同步改测试）。
- 不 force push、不直推 master；不杀 3000/3200 端口上的进程；不覆盖/重新 clone 仓库；开 PR 后不要再推只改文档/PROGRESS 的提交。
- 额度剩约 3% 或 usage/rate limit 时，立刻写 docs/handoff/calendar-time-grid-allday-span-2026-10-21/HANDOFF.md（进度、分支、未完成、下一步）后停止。
- 任务明显比预期难、反复失败时写 HANDOFF，建议看护改派更强模型。

完成后在 PROGRESS 与输出里用中文写：用户可感变化、PR 链接、合并 commit、验证结果、遗留、所用模型（ZCode GLM-5.3）。
