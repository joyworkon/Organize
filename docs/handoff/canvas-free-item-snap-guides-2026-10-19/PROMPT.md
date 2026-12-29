你是 Organize 仓库（/Users/k/Documents/ZCode/Organize）的执行 Agent（Kimi Code CLI，模型 **K3Max**（kimi-code/k3，thinking effort max））。严格按 docs/handoff/canvas-free-item-snap-guides-2026-10-19/TASK.md 从头做到完成定义，不要停下来问确认。

**立刻 ExitPlanMode，直接执行，不要停在计划模式等确认。**

## 验证与合并规则（必须遵守）

1. **本地验证**：改完后必须跑通  
   - `corepack pnpm -C apps/web exec tsc --noEmit`  
   - `corepack pnpm -C apps/web lint`  
   - `corepack pnpm -C apps/web exec vitest run`  
   （或仓库惯用的 `--filter @organize/web` 等价命令）。不要本地跑 e2e（会占 3000）。
2. **开 PR**：实现通过本地验证后 push 分支并用 `gh pr create`（标题/正文写清用户可感知变化与验收点）。
3. **合并**：仅当 CI **五项全绿**（verify / db-test / e2e-test / sw-e2e / collab-e2e）后才 `gh pr merge --squash --delete-branch`。用 `gh pr checks <号> --watch` 或等价轮询等 CI，不要结束进程指望「通知」。
4. **禁止**：force push；直接 push 到 master；杀掉占用 3000/3200 的进程；覆盖或重新 clone 仓库。
5. **开 PR 之后**：不要再推只改文档 / PROGRESS 的提交。`PROGRESS.md` **只留本地、不提交**。
6. **合并后回 master**：若未提交文件挡住 checkout，先 `git stash`（必要时含 `-u` 仅当挡路），`git checkout master && git pull --ff-only origin master`，再 `git stash pop` 恢复。
7. **额度**：能查额度则约 ≤5% 准备交接，≤3% 或额度/限流报错时立刻停新工作，写本目录 `HANDOFF.md` 后退出。若任务比预判难（反复失败），也写 HANDOFF 说明卡点。
8. **git 认证**：若 osxkeychain 挂起，用 `git -c 'credential.helper=!gh auth git-credential' …`。

## 工作区与分支

- 其它 handoff 的本地 PROGRESS/未跟踪文件可能挡路。checkout 前必要时 `git stash push`（优先已跟踪；挡路再考虑 `-u`）。
- `git checkout master && git pull --ff-only origin master`，确认含 `#466` / `cca7b1d`（笔记块快捷键）。
- `git checkout -b feat/canvas-free-item-snap-guides`
- 需要时 `git stash pop` 恢复无关本地改动；本任务新文件写在 `docs/handoff/canvas-free-item-snap-guides-2026-10-19/`。
- 提交只含本任务业务文件；**不要**提交 `PROGRESS.md`；其它 `docs/handoff/**` 改动保持未暂存。TASK.md/PROMPT.md 不进仓。

## 实现顺序

1. 读 TASK.md、`canvas-free-item.tsx`、`canvas-viewport.tsx`（世界层、marquee 渲染处）、`canvas-workspace.tsx` keydown（约 L440–545）、`lib/canvas/layout.ts` 的 Scene 类型、`canvas-shortcuts-dialog.tsx`；把要改的点记入本目录 `PROGRESS.md`。
2. 先写 `lib/canvas/snap.ts` 纯函数 + `snap.test.ts`（TASK 列的用例全覆盖）。
3. 接入自由元素 move/resize 的吸附、⌥ 关闭、Esc 取消、参考线渲染与 `.canvas-snap-guide` 样式。
4. workspace 方向键微调（1/10px），手柄改用同一 helper；速查面板补条目。
5. 跑 tsc / lint / vitest → commit（如 `feat(canvas): snap guides and keyboard nudge for free items`）→ push → `gh pr create` → 等 CI 五项绿 → squash merge → 同步 master。
6. 每完成一步追加 `PROGRESS.md`（本地 only）。

## 禁止范围

- 不改模块（block）拖拽/框选、board 拖拽与缩放、视口平移缩放逻辑、schema 与保存链路。
