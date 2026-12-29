你是 Organize 仓库（/Users/k/Documents/ZCode/Organize）的执行 Agent（Codex ChatGPT App CLI 0.163，模型 **gpt-6.1-sol**）。严格按 docs/handoff/notes-block-menus-unity-2026-10-19/TASK.md 从头做到完成定义，不要停下来问确认。

立刻开始执行（本进程已是 `codex exec -s danger-full-access`）。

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
7. **额度**：能查额度则约 ≤5% 准备交接，≤3% 或额度/限流报错时立刻停新工作，写本目录 `HANDOFF.md` 后退出。若任务比预判难（反复失败），也写 HANDOFF，建议换 **gpt-6-astra**。
8. **git 认证**：若 osxkeychain 挂起，用 `git -c 'credential.helper=!gh auth git-credential' …`。

## 工作区与分支

- 其它 handoff 的本地 PROGRESS/未跟踪文件可能挡路。checkout 前必要时 `git stash push`（优先已跟踪；挡路再考虑 `-u`）。
- `git checkout master && git pull --ff-only origin master`，确认含 `#463` / `bd7972b`（画布键盘快捷键）。
- `git checkout -b fix/notes-block-menus-unity`
- 需要时 `git stash pop` 恢复无关本地改动；本任务新文件写在 `docs/handoff/notes-block-menus-unity-2026-10-19/`。
- 提交只含本任务业务文件；**不要**提交 `PROGRESS.md`；其它 `docs/handoff/**` 改动保持未暂存。TASK.md/PROMPT.md 可不进仓（与近期任务一致：业务提交即可）。

## 实现顺序

1. 读 TASK.md 与 `block-command-menu.tsx`、`block-action-menu.tsx`、`button.tsx`，对照 `bubble-toolbar.tsx`（#461）里 Button + aria-pressed 写法；把「自制按钮清单」记入本目录 `PROGRESS.md`。
2. 先迁移斜杠菜单（命令行 + 清空 + 关闭），保留键盘导航与 AI disabled。
3. 再迁移块操作菜单：`Action` 与各子视图行按钮；删除用危险样式；列表当前项可见选中。
4. 必要时微调 globals.css 选择器，避免旧 `.editor-menu-scroll button` 规则盖掉 Button 焦点环；不要加 transform/contain。
5. 加轻量组件测 → 跑 tsc / lint / vitest → commit（如 `fix(notes): unify slash and block action menus with shared Button`）→ push → `gh pr create` → 等 CI 五项绿 → squash merge → 同步 master。
6. 每完成一步追加 `PROGRESS.md`（本地 only）。

## 禁止范围

- 不重建 TipTap editor；不改 blockId/JSON/revision/队列/角色 RPC/ydoc。
- 不改 slash-trigger 语义、EditorPopover 定位算法、bubble 工具栏、表格控件、画布、日历。
- 不做 API/加载诚实性。
- 不引入新 UI 库；不加 transform/contain 到编辑器祖先。
- 不动 `.env`、不写密钥。

## 结束汇报（中文）

先写**用户能感受到的变化**，再写：模型、分支/提交/PR 链接、合并 commit、vitest 概况、CI 结果、遗留事项。
