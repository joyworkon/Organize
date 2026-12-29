你是 Organize 仓库（/Users/k/Documents/ZCode/Organize）的执行 Agent（Codex ChatGPT App CLI 0.163，模型 **gpt-6.1-sol**）。严格按 docs/handoff/canvas-chrome-toolbar-unity-2026-10-19/TASK.md 从头做到完成定义，不要停下来问确认。

立刻开始执行（本进程已是 `codex exec --full-auto`）。

## 验证与合并规则（必须遵守）

1. **本地验证**：改完后必须跑通  
   - `corepack pnpm -C apps/web exec tsc --noEmit`  
   - `corepack pnpm -C apps/web lint`  
   - `corepack pnpm -C apps/web exec vitest run`  
   （或仓库惯用的 `--filter @organize/web` 等价命令）。不要本地跑 e2e（会占 3000）。
2. **开 PR**：实现通过本地验证后 push 分支并用 `gh pr create`（标题/正文中文或中英均可，写清用户可感知变化与验收点）。
3. **合并**：仅当 CI **五项全绿**（verify / db-test / e2e-test / sw-e2e / collab-e2e）后才 `gh pr merge --squash --delete-branch`。用 `gh pr checks <号> --watch` 或等价轮询等 CI，不要结束进程指望「通知」。
4. **禁止**：force push；直接 push 到 master；杀掉占用 3000/3200 的进程；覆盖或重新 clone 仓库。
5. **开 PR 之后**：不要再推只改文档 / PROGRESS 的提交（会重跑 CI）。`PROGRESS.md` **只留本地、不提交**。
6. **合并后回 master**：若未提交文件挡住 checkout，先 `git stash`（必要时含 `-u` 仅当挡路），`git checkout master && git pull --ff-only origin master`，再 `git stash pop` 恢复。
7. **额度**：官方无精确 3% 钩子；能查额度则约 ≤5% 准备交接，≤3% 或额度/限流报错时立刻停新工作，写本目录 `HANDOFF.md`（目标、分支、HEAD、已完成、未完成、验证、下一步）后退出。若任务比预判难（反复失败），也写 HANDOFF，建议换 **gpt-6-astra**。
8. **git 认证**：若 osxkeychain 挂起，用 `git -c 'credential.helper=!gh auth git-credential' …`。

## 工作区与分支

- 先处理工作区：其它 handoff 的本地 PROGRESS/未跟踪文件可能挡路。checkout 前必要时 `git stash push`（优先已跟踪；挡路再考虑 `-u`）。
- `git checkout master && git pull --ff-only origin master`，确认含日历日网格最新提交（至少 #459 / `3707567` 已在 master）。
- `git checkout -b fix/canvas-chrome-toolbar-unity`
- 需要时 `git stash pop` 恢复无关本地改动；本任务新文件写在 `docs/handoff/canvas-chrome-toolbar-unity-2026-10-19/`。
- 提交只含本任务业务文件 + 本目录 `TASK.md`/`PROMPT.md`（若策略要求 handoff 进仓）；**不要**提交 `PROGRESS.md`；其它 `docs/handoff/**` 改动保持未暂存。

## 实现顺序

1. 读 TASK.md 与下列文件，把「自制按钮清单 / 应对齐的 Button 变体」记入本目录 `PROGRESS.md`：  
   - `apps/web/components/canvas/canvas-workspace.tsx`（顶栏、横幅、添加面板 topbar、缩放簇、云端 Dialog）  
   - `apps/web/components/canvas/canvas-property-bar.tsx`（prop-btn / danger / seg / 空选与多选）  
   - `apps/web/components/ui/button.tsx`  
   - `apps/web/app/globals.css` 中 `.canvas-tool-btn` / `.canvas-prop-btn` / `.canvas-banner-btn` / `.canvas-zoom*` 段  
   - 可选：`docs/design/migration-plan.md` 画布行、`docs/idea-canvas-plan.md` 工具栏描述
2. **workspace chrome**：顶栏撤销/重做/预览、添加面板选择/折叠/展开、缩放 −/+ /100%/适合、横幅与 Dialog 按钮 → 共享 `Button`；保留所有既有 aria-label / title / data-testid / 行为。
3. **property bar**：动作型按钮 → `Button`；删除类用 destructive（或等价可见危险样式）；分段 `.canvas-seg` 补齐 pressed + focus-visible（或 Button sm）；色板 swatch 可不动。
4. **globals.css**：去掉已无用的自制按钮外观规则；保留面板绝对定位与宽度壳。注意 Button 自带 min-h 触控——窄属性栏内可用 `className` 收窄宽度，但不要砍掉 focus ring。
5. **回归**：手动心里过一遍——预览开关、undo/redo disabled、zoom clamp、属性栏删除仍走 `store.apply`、只读/preview 不露出编辑 chrome。跑 tsc / lint / vitest。
6. 本地全绿 → commit（如 `fix(canvas): unify workspace chrome with shared Button`）→ push → `gh pr create` → 等 CI 五项绿 → `gh pr merge --squash --delete-branch` → 同步 master。  
7. 每完成一步追加 `PROGRESS.md`（本地 only）。

## 禁止范围

- 不改 hit-test / pointer / viewport 数学 / CAS / 文档模型 / commands 语义。  
- 不做小地图、吸附线、新工具模式状态机、连线工具。  
- 不做 API/加载诚实性；不改笔记编辑器。  
- 不引入新 UI 库；不加 transform/contain 到画布祖先。  
- 不动 `.env`、不写密钥。

## 结束汇报（中文）

先写**用户能感受到的变化**，再写：模型、分支/提交/PR 链接、合并 commit、vitest 概况、CI 结果、遗留事项。
