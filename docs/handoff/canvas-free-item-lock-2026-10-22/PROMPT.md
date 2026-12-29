你是 Codex（ChatGPT App 自带 CLI）。Organize 仓库：/Users/k/Documents/ZCode/Organize。立刻开始执行，不要停在计划阶段。

任务：完整阅读并实现 docs/handoff/canvas-free-item-lock-2026-10-22/TASK.md（构思画布：自由元素锁定——防误拖/误缩放，可解锁，随文档保存）。

先读 AGENTS.md、DESIGN.md、docs/ui-change-guide.md、docs/idea-canvas-plan.md、docs/idea-canvas-usage.md，以及：
- apps/web/lib/canvas/model.ts（CanvasFreeItem）
- apps/web/lib/canvas/validation.ts（freeItems 校验）
- apps/web/lib/canvas/commands.ts、free-layers.ts、free-resize.ts、snap.ts
- apps/web/components/canvas/use-canvas-pointer.ts、canvas-free-resize-handles.tsx、canvas-free-group-resize.tsx
- apps/web/components/canvas/free-item-actions.ts、canvas-arrange.tsx、canvas-property-bar.tsx、canvas-context-menu.tsx、canvas-shortcuts.ts

## 基线
- 最新 master：`8bc70c4e0f5d6d15121cf95b81f8ff2768e54f81`（PR #520 已合）。
- 分支名：`feat/canvas-free-item-lock`。
- 模型：**gpt-6.1-sol**（普通 UX：可选 locked 字段 + 命令 + 指针/手柄/属性栏接线；不碰协作/CAS）。若反复翻车或要动保存合同，写 HANDOFF 并建议升 astra。
- **不要重做**：#516 PNG、#513 形状、#510 便签、#519 查找、对齐/分布/图层/剪贴板/连接线/大纲/预览；#520 笔记 @。

## 流程与规则
1. 从最新 master 切分支（`git fetch origin master && git checkout -B feat/canvas-free-item-lock origin/master` 或等价；未提交文件挡住则先 `git stash -u`，切好后 `git stash pop`；不要丢 docs/handoff）。
2. 同目录 PROGRESS.md 记进度与设计决策（**只留本地，不提交 handoff/PROGRESS**）。只在 PR 真正合并后勾「已合并」。
3. 实现 TASK 全部目标；补 validation/命令单测 + 至少 1 条 e2e；回归拖移/缩放/对齐相关用例。
4. 本地验证：`npx tsc --noEmit`、`npx next lint --dir lib --dir components --dir app --max-warnings 0`、`npx vitest run`；相关 e2e 尽量过。
5. 只提交本任务源码/测试（及确属必要的 globals.css），开 PR 到 `joyworkon/Organize`（中文标题/描述，**先写用户能感受到的变化**）。
6. `gh pr checks --watch` 等 CI 五项（verify、db-test、e2e-test、sw-e2e、collab-e2e）全绿后 **squash-merge**，删远程分支，切回 master 并 pull（被挡住先 stash 再恢复）。CI 红就修再推。
7. 禁止：force push、直推 master、杀 3000/3200 端口、覆盖/重新 clone、开 PR 后再推只改文档/PROGRESS 的提交。
8. 额度约 3% 或 usage/rate limit：先写同目录 HANDOFF.md + RESUME-PROMPT.md 再停。
9. 结束总结：用户可感变化（先一两句人话）、改动、PR、合并提交、验证、遗留、所用模型（**gpt-6.1-sol**）。

## 硬约束
- 只用现有设计 token 与共享 Button / `@/components/icons`；零新依赖。
- `schemaVersion` 保持 2；仅给 freeItem 加可选 `locked?: boolean`。
- 不改 blockId 策略、revision、保存队列、角色 RPC、ydoc 顺序。
- 不在画布祖先加 `transform`/`contain`。
- 保持现有 e2e 选择器；新按钮 `aria-label="锁定自由元素"` / `"解锁自由元素"`。
- 不做版面锁定、持久分组、旋转、PDF、连接线端点重绑。
