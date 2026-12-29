你是 Organize 仓库（/Users/k/Documents/ZCode/Organize）的执行 Agent（Kimi Code CLI，模型 **K3Max**（kimi-code/k3，thinking effort max））。严格按 docs/handoff/notes-sidebar-tree-actions-2026-10-19/TASK.md 从头做到完成定义，不要停下来问确认。

**立刻 ExitPlanMode，直接执行，不要停在计划模式等确认。**

## 验证与合并规则（必须遵守）

1. **本地验证**：改完后必须跑通
   - `corepack pnpm -C apps/web exec tsc --noEmit`
   - `corepack pnpm -C apps/web lint`
   - `corepack pnpm -C apps/web exec vitest run`
   不要本地跑 e2e（会占 3000）。
2. **开 PR**：本地验证通过后 push 分支并 `gh pr create`（标题/正文先写用户可感知变化，再写技术细节与验收点）。
3. **合并**：仅当 CI **五项全绿**（verify / db-test / e2e-test / sw-e2e / collab-e2e）后才 `gh pr merge --squash --delete-branch`。用 `gh pr checks <号> --watch` 或等价轮询等 CI，不要结束进程指望「通知」。CI 失败就修，修好再等全绿。
4. **禁止**：force push；直接 push 到 master；杀掉占用 3000/3200 的进程；覆盖或重新 clone 仓库。
5. **开 PR 之后**：不要再推只改文档 / PROGRESS 的提交。`PROGRESS.md` **只留本地、不提交**。
6. **合并后回 master**：若未提交文件挡住 checkout，先 `git stash`（必要时含 `-u` 仅当挡路），`git checkout master && git pull --ff-only origin master`，再 `git stash pop` 恢复。
7. **额度**：能查额度则约 ≤5% 准备交接，≤3% 或额度/限流报错时立刻停新工作，写本目录 `HANDOFF.md`（做到哪、分支、PR 号、CI 状态、下一步）后退出。若任务比预判难（反复失败），也写 HANDOFF 说明卡点。
8. **git 认证**：若 osxkeychain 挂起，用 `git -c 'credential.helper=!gh auth git-credential' …`。

## 工作区与分支

- 其它 handoff 的本地 PROGRESS/未跟踪文件可能挡路。checkout 前必要时 `git stash push`（优先已跟踪；挡路再考虑 `-u`）。
- `git checkout master && git pull --ff-only origin master`，确认含 `#468` / `d6dc3ab`。
- `git checkout -b feat/notes-sidebar-tree-actions`
- 需要时 `git stash pop` 恢复无关本地改动；本任务的 PROGRESS.md 写在 `docs/handoff/notes-sidebar-tree-actions-2026-10-19/`。
- 提交只含本任务业务文件；**不要**提交 `PROGRESS.md`、TASK.md、PROMPT.md；其它 `docs/handoff/**` 改动保持未暂存。

## 实现顺序

1. 读 TASK.md、`apps/web/components/layout/sidebar.tsx`（SidebarNoteTree 与分组 drop）、`components/notes/note-card.tsx` 的右键菜单与删除/重命名逻辑、`components/notes/note-move-dialog.tsx` 及其在 `app/(main)/notes/page.tsx` 的接法、`lib/notes/create-note.ts`、`lib/notes/tree.ts`，把勘察结论和要改的点记入 `PROGRESS.md`。
2. 先写合法 drop 判断 / 展开持久化等纯函数 + 单测。
3. 接入悬停「+」「⋯」与右键菜单（复用现有组件与逻辑）。
4. 拖放嵌套 + 高亮 + 失败回滚提示。
5. 展开记忆 + 自动展开祖先 + scrollIntoView。
6. 焦点环与 aria-label。
7. 组件测试（TASK 验收第 6 条）。
8. tsc / lint / vitest → commit（如 `feat(notes): sidebar tree row actions, context menu, drag-to-nest`）→ push → `gh pr create` → 等 CI 五项绿 → squash merge → 同步 master。
9. 每完成一步追加 `PROGRESS.md`（本地 only）。最后输出总结：用户能感受到的变化、改动文件、PR 号、合并提交、验证结果、遗留。

## 禁止范围

- 不改笔记文档 JSON / blockId / revision / 保存队列 / 角色 RPC / ydoc 保存顺序；不改数据库 schema。
- 不引入新依赖；只用现有 token / Tailwind 类与共享组件。
- 不做同级拖拽排序。
