你是 Codex（ChatGPT App 自带 CLI）。Organize 仓库：/Users/k/Documents/ZCode/Organize。立刻开始执行，不要停在计划阶段。

任务：完整阅读并实现 docs/handoff/canvas-inboard-find-2026-10-22/TASK.md（构思画布：画布内 ⌘F 查找页面名/模块文字/便签/连接线标签，并跳转适合选区）。

先读 AGENTS.md、DESIGN.md、docs/ui-change-guide.md、docs/idea-canvas-plan.md、docs/idea-canvas-usage.md，以及：
- apps/web/lib/canvas/model.ts、list-summary.ts（文本抽取参考）
- apps/web/components/canvas/canvas-workspace.tsx、canvas-shortcuts.ts、canvas-shortcuts-dialog.tsx、canvas-viewport.tsx（fitSelection / zoomToFitBounds）
- 笔记对标（只学交互，不要接 TipTap）：apps/web/components/editor/note-search-dialog.tsx、apps/web/lib/editor/note-find-replace.ts
- apps/web/lib/hooks/use-hotkey.ts（isTypingTarget / hasOpenDialog）

## 基线
- 最新 master：`01b3caa11a2e8473385888d905a42bf164c47566`（PR #518 已合）。
- 分支名：`feat/canvas-inboard-find`。
- 模型：**gpt-6.1-sol**（普通 UX：纯函数检索 + 顶栏查找条 + 快捷键接线；不碰协作/CAS）。若判断更复杂或反复翻车，写 HANDOFF 说明并建议升 astra。
- **不要重做**：#492 列表搜索、#498 连接线工具条、#501 转自由、#504 预览翻页、#507 大纲排序、#510 便签、#513 形状、#516 PNG 导出、#517 日历托盘、#518 笔记附件工具栏；以及对齐/分布/层级/缩放/吸附/剪贴板/小地图/触屏。

## 流程与规则
1. 从最新 master 切分支（`git fetch origin master && git checkout -B feat/canvas-inboard-find origin/master` 或等价；若未提交文件挡住切换，先 `git stash -u`，切好后 `git stash pop`；不要丢 docs/handoff）。
2. 在同目录 PROGRESS.md 记录进度与设计决策（**只留本地，不提交 PROGRESS.md 或任何 handoff 文件**）。只在 PR 真正合并后才勾「已合并」。
3. 实现 TASK.md 全部目标行为；补 `board-find` 纯函数单测 + FindBar 组件测 + 至少 1 条 e2e；回归既有画布快捷键/预览用例。
4. 本地验证：`npx tsc --noEmit`、`npx next lint --dir lib --dir components --dir app --max-warnings 0`、`npx vitest run`；相关 e2e 尽量过。
5. 只提交本任务源码/测试（及确属必要的 globals.css），开 PR 到 `joyworkon/Organize`（中文标题/描述，**先写用户能感受到的变化**）。
6. 用 `gh pr checks --watch` 等 CI 五项全绿（verify、db-test、e2e-test、sw-e2e、collab-e2e）后 **squash-merge**，删远程分支，切回 master 并 pull（被本地改动挡住先 stash 再恢复）。CI 红就修再推。
7. 禁止：force push、直推 master、杀 3000/3200 端口进程、覆盖或重新 clone 仓库、开 PR 后再推只改文档/PROGRESS 的提交。
8. 额度快到约 3% 或 usage/rate limit：先写同目录 HANDOFF.md + RESUME-PROMPT.md（完成/未完成/下一步/分支提交）再停。
9. 结束总结：用户可感变化（先一两句人话）、改动、PR、合并提交、验证、遗留、所用模型（**gpt-6.1-sol**）。

## 硬约束
- 界面只用现有设计 token 和共享组件（Button、`@/components/icons` 的 Search/ArrowUp/ArrowDown/X）；零新依赖。
- 不改 blockId 生成策略、document JSON 结构/字段名、revision、保存队列、角色 RPC、ydoc 保存顺序（查找是只读 UI + 选区/视口副作用）。
- 不在编辑器/画布祖先加 `transform`/`contain`。
- 保持现有 e2e 选择器；新条 `data-testid="canvas-find-bar"`，查询框 `aria-label="查找画布内容"`。
- 不做替换、正则高级选项、列表页改动、持久画框/分组、锁定、连接线端点重绑、PDF。
