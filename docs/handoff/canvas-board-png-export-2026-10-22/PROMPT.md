你是 ZCode（GLM-5.3）。立刻执行，不要计划模式。Organize 仓库路径：/Users/k/Documents/ZCode/Organize。立刻开始执行，不要停在计划阶段（若在计划模式立刻 ExitPlanMode）。

任务：完整阅读并实现 docs/handoff/canvas-board-png-export-2026-10-22/TASK.md（构思画布：把当前选中页面导出为 PNG，含与页面相交的自由元素与两端都在页内的连接线）。

先读 AGENTS.md、DESIGN.md、docs/ui-change-guide.md、docs/idea-canvas-plan.md（§5/§7 导出增量与 §3.5 自由元素归属）、docs/idea-canvas-usage.md「已知边界」，以及：
- apps/web/components/canvas/canvas-property-bar.tsx、canvas-outline-panel.tsx、canvas-board.tsx、canvas-workspace.tsx
- apps/web/lib/canvas/layout.ts（scene / freeItemHeight / sceneBounds）、minimap.ts、model.ts
- 字体就绪：画布对 `organize:fonts-ready` / `data-fonts-ready` 的现有处理
- 可参考列表缩略图只做抽象预览（list-summary），不要误当成导出实现

## 基线
- 最新 master：`609c26ebacd9c06a9c0ba3f726a87a9d52d3d369`（PR #515 已合）。
- 分支名：`feat/canvas-board-png-export`。
- 模型：ZCode GLM-5.3（Codex 额度用尽，约北京时间 12:06 恢复；本任务由 ZCode 做完）。若光栅化/跨域图片路径反复翻车，写 HANDOFF 说明；不要擅自改成导出整幅画布或 PDF。
- **不要重做**：#498 连接线、#501 转自由、#504 预览翻页、#507 大纲排序、#510 便签、#513 自由形状、#515 同步区块；以及对齐/分布/层级/缩放/吸附/剪贴板/小地图/触屏。

## 流程与规则
1. 从最新 master 切分支 `feat/canvas-board-png-export`（`git fetch origin master && git merge --ff-only origin/master` 或等价；若未提交文件挡住切换，先 `git stash -u`，切好/拉完后再 `git stash pop` 恢复；不要丢 docs/handoff）。
2. 在 docs/handoff/canvas-board-png-export-2026-10-22/PROGRESS.md 记录进度与设计决策（**只留本地，不要提交 PROGRESS.md 或其他 handoff 文件**）。
3. 实现 TASK.md 全部目标行为；补纯函数单测 +（建议）编排层测 + 至少 1 条 e2e；回归既有画布 e2e。
4. 本地验证：`npx tsc --noEmit`、lint（零警告）、`npx vitest run`；相关 e2e 尽量过。
5. 只提交本任务源码/测试（及确属必要的 globals.css），开 PR（中文标题/描述，**先写用户能感受到的变化**）。
6. 用 gh 等 CI 五项全绿（verify、db-test、e2e-test、sw-e2e、collab-e2e）后 **squash-merge**，删远程分支，切回 master 并 pull。若切回 master 时有本地改动挡住，先 stash 再 restore。CI 红就修再推。
7. 禁止：force push、直推 master、杀 3000/3200 端口进程、覆盖或重新 clone 仓库、开 PR 后再推只改文档/PROGRESS 的提交。
8. 额度快到约 3% 或无法继续时：先写同目录 HANDOFF.md + RESUME-PROMPT.md（完成/未完成/下一步/分支提交）再停。
9. 结束总结：用户可感变化（先一两句人话）、改动、PR、合并提交、验证、遗留、所用模型（ZCode GLM-5.3）。

## 硬约束
- 界面只用现有 token / 共享组件（Button、toast、`@/components/icons` 的 Download 等）；优先零新依赖；仅当 foreignObject 路径在 Chromium e2e 稳定不过时才允许单一轻量 `html-to-image`，并在 PROGRESS 说明。
- 不改 blockId 生成策略、document JSON 结构、revision、保存队列、角色 RPC、ydoc 保存顺序（导出是只读副作用）。
- 不在编辑器/画布祖先加 `transform`/`contain`。
- 保持现有 e2e 选择器；新按钮稳定 `aria-label="导出页面为 PNG"`。
- 不做 PDF/SVG/PPTX、整幅画布导出、视口导出、多页 zip、云端分享、旋转/锁定/形状描边。
