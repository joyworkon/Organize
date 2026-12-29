立刻开始执行，不要停在计划阶段（若处于 plan mode，立刻 ExitPlanMode，直接执行）。Organize 仓库：/Users/k/Documents/ZCode/Organize。

任务：完整阅读并实现 docs/handoff/notes-emoji-shortcode-2026-10-22/TASK.md（笔记正文输入「:关键词」弹出 emoji 建议并插入，带最近使用）。

先读 AGENTS.md、DESIGN.md、docs/ui-change-guide.md，以及：
- apps/web/components/editor/extensions/page-link-trigger.ts、apps/web/components/editor/page-link-menu.tsx（照抄触发与浮层模式）
- apps/web/lib/editor/callout-icons.ts、apps/web/components/editor/extensions/callout.tsx
- apps/web/components/editor/slash-recent-commands.ts、highlight-match.tsx
- apps/web/components/editor/tiptap-editor.tsx、editor-extensions.ts
- 现有 e2e：apps/web/e2e 下与 page-link / slash / mention 相关规格

## 基线
- 最新 master：`186091e`（PR #522 已合）。
- 分支名：`feat/notes-emoji-shortcode`。
- **不要重做**：#506 `[[` 页面链接、#520 `@` 页面链接、#491 斜杠菜单、#500 标注图标搜索。

## 流程与规则
1. 从最新 master 切分支（`git fetch origin master && git checkout -B feat/notes-emoji-shortcode origin/master`；未提交文件挡住则先 `git stash -u`，切好后 `git stash pop`；不要丢 docs/handoff）。
2. 同目录 PROGRESS.md 记进度与设计决策（**只留本地，不提交 handoff/PROGRESS**）。只在 PR 真正合并后勾「已合并」。
3. 实现 TASK 全部目标；补纯函数/组件单测 + 至少 1 条 e2e；回归既有编辑器相关 e2e。
4. 本地验证：在 apps/web 下 `npx tsc --noEmit`、`npx next lint --dir lib --dir components --dir app --max-warnings 0`、`npx vitest run`；相关 e2e 尽量过。
5. 只提交本任务源码/测试（及确属必要的 globals.css），开 PR 到 `joyworkon/Organize`（中文标题/描述，**先写用户能感受到的变化**）。
6. `gh pr checks --watch` 等 CI 五项（verify、db-test、e2e-test、sw-e2e、collab-e2e）全绿后 **squash-merge**，切回 master 并 pull（被挡住先 stash 再恢复）。CI 红就修再推。
7. 禁止：force push、直推 master、杀 3000/3200 端口进程、覆盖/重新 clone、开 PR 后再推只改文档/PROGRESS 的提交。
8. 额度约 3% 或撞 5 小时限额/限流：先写同目录 HANDOFF.md + RESUME-PROMPT.md（含当前分支、已改文件、剩余步骤）再停，保留未提交改动。
9. 结束总结：用户可感变化（先一两句人话）、改动、PR、合并提交、验证、遗留、所用 Agent/模型。

## 硬约束
- 只用现有设计 token 与共享组件 / `@/components/icons`；零新依赖。
- 不为排版重建 editor 实例；不改 blockId / document JSON 结构 / revision / 保存队列 / 角色 RPC / ydoc 保存顺序；不改后端/数据库。
- 不在编辑器祖先加 `transform`/`contain`。
- 保持现有 e2e 选择器（必要时同步改测试）。
