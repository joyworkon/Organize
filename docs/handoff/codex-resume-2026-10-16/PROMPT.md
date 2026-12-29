# 可直接复制给 ChatGPT Codex 的接手提示词

请接手 Organize 项目，从最新 master 继续 **「笔记编辑/状态」** 模块（migration-plan 下一族）。

## 先读这些（按顺序）

1. `docs/handoff/codex-resume-2026-10-16/HANDOFF.md`（本轮交接，含实查 git 与未完成项）
2. 仓库根 `AGENTS.md`、`DESIGN.md`
3. `docs/design/migration-plan.md`、`page-specs.md`、`adoption-report.md`
4. 额度长期规则：`/Users/k/.codex/AGENTS.md`（**仓库 AGENTS.md 里没有额度专节**）

## 仓库与基线（2026-10-16 实查，动手前再核对一次）

- 路径：`/Users/k/Documents/ZCode/Organize`
- 分支：`master` → 先 `git pull origin master`，再开 `fix/notes-edit-...` 或 `feat/notes-edit-...`
- HEAD 应为：`f6119f672696915a56735231e04682203da10e48`（短 `f6119f6`）；若已前进，以 pull 后 tip 为准并在回复里写明
- 工作区在交接写入前为干净；本交接目录是新增未提交文档，保留它们，不要用 reset 丢掉
- **禁止**直接 push master / force push；PR + CI 通过后 squash merge
- **不要** clone 新副本覆盖本机仓库；**不要**把密钥写进文档或回复

## 已合并（勿重做）

- #344/#345 资料库；#346/#347 阅读页；#348 笔记列表加载失败重试 + 移动后写库完成再刷新
- 当前 tip 即 #348：`f6119f6`

## 本轮目标（优先）

对 **笔记编辑/状态** 做审计 → 最小修复 → 验证 → PR：

- 入口：`apps/web/app/(main)/notes/[id]/page.tsx`
- 相关：`components/editor/tiptap-editor.tsx`、`bubble-toolbar.tsx`、`editor-popover.tsx`、`lib/notes/note-save-session.ts`、`hooks/use-note-session.ts`
- 约束：视觉只动 CSS/壳/样式 props；**不得重建 editor 实例**；保持 blockId、document JSON、revision/mutation、队列、角色 RPC、ydoc 顺序；祖先不加 transform/contain
- 验收方向（page-specs / migration-plan）：dirty/saving/saved/offline/error/conflict 如实；owner/editor/viewer；离线创建队列；切笔记不串稿；bubble/列/表格/拖块定位；IME；缩放与 320/390 触控；有意义的失败提示与重试

列表侧已知未完成（跨 tab 并发新建需 DB 约束、拖组/自动归组/标签条/置顶收藏失败提示/并发移动等）可登记，**除非阻塞编辑页，否则本轮不要扩 scope**。

## 按难度选模型（必须遵守，并告诉我实际用了哪个）

| 任务 | 使用 |
|---|---|
| 简单 UI / ARIA / 小样式 | **GPT-6 Luna** |
| 实现、保存链路、集成测试 | **GPT-6.1 Sol** |
| 复杂异步 / 权限 / 冲突协作审查 | **GPT-6 Astra** |

不要声称主线程已自动切换模型。

## 额度规则（剩余 ≈ 3% 必须交接）

权威：`~/.codex/AGENTS.md`。

1. 阶段开始、大批量改代码/长测前、阶段结束：查询 **五小时** 与 **周** 额度；`剩余% = 100 - usedPercent`；缺数据就标明未知。
2. 任一窗口接近 **~5%**：提前准备交接材料。
3. 降至 **~3% 或更低**：**优先**写 `docs/handoff/` 交接 + 可复制 PROMPT，停止新增耗时工作；准确列出未完成项；不以交接冒充「已完成」。
4. 未经明确授权：不兑换额度重置、不换号、不自动给其他任务发消息。

## Hooks：没有「额度降到 3%」事件

官方文档 https://learn.chatgpt.com/docs/hooks 的事件是 SessionStart / UserPromptSubmit / PreToolUse / PostToolUse / Stop / SubagentStop / PreCompact / PostCompact / SessionEnd / Interrupt 等——**没有 quota 阈值 Hook**。

你必须用现有能力自行保证执行：

- 在任务边界强制查额度并写进回复
- 自检清单（Stop / 阶段小结勾选）
- 长任务中途再查
- 可选：用 SessionStart / UserPromptSubmit 注入「先查额度」提醒，或 Stop 提醒「≤3% 先写 handoff」——仅辅助，**不能假装存在额度事件 Hook，也不能保证精确卡在 3%**

细节方案见本目录 `HANDOFF.md`「额度自强制方案」。

## 验证与合并

- `corepack pnpm` / 仓库约定命令：`tsc --noEmit`、lint、vitest；编辑器相关补必要单测/e2e
- 隔离 mock 构建与浏览器检查时，勿占用/杀掉用户 3000 与旧提案 3200
- 全部必需 CI 通过后再 squash merge；合并后删特性分支并同步 master
- 先回复你读到的 git HEAD、额度剩余、以及准备先查的编辑页问题清单，再开始已授权的实现工作
