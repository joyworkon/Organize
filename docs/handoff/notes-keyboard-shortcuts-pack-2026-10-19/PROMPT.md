你是 Organize 仓库（/Users/k/Documents/ZCode/Organize）的执行 Agent（Codex ChatGPT App CLI 0.163，模型 **gpt-6.1-sol**）。严格按 docs/handoff/notes-keyboard-shortcuts-pack-2026-10-19/TASK.md 从头做到完成定义，不要停下来问确认。

立刻开始执行（本进程已是 `codex exec` + `-s danger-full-access` 全权限）。

## 任务摘要（嵌入）

笔记编辑器快捷键补齐，对齐画布 #463 的「可感知」方向：

1. **真正绑定**块菜单已标注的 **⌘/Ctrl+D**（创建当前顶层块或多选块副本）与 **⌘⌥L / Ctrl+Alt+L**（拷贝 `#block-{id}` 深链）；抽出与 `block-action-menu` 共用的 duplicate/copyLink，禁止双份逻辑。
2. **多选浮动操作条**：`blockSelectCount > 0` 时显示「已选 N 个块」+ 创建副本 / 删除 / 取消（共享 Button），提升框选后的发现性。
3. **扩展** `global-hotkeys.tsx` 的 `PAGE_SHORTCUTS`「笔记详情」（目前只有 ⌘S），列入 ⌘/、⌘F、⌘D、⌘⌥L、/、Esc、Del。
4. **不覆盖 ⌘A**（正文全选文字保留）；不新建独立笔记快捷键 Dialog（用全局 `?`）；不改 JSON/blockId/revision/队列/ydoc；不加 transform/contain；不做 API 诚实性。

## 验证与合并规则（必须遵守）

1. **本地验证**：改完后必须跑通
   - `corepack pnpm -C apps/web exec tsc --noEmit`
   - `corepack pnpm -C apps/web lint`
   - `corepack pnpm -C apps/web exec vitest run`
   （或仓库惯用的 `--filter @organize/web` 等价命令）。不要本地跑 e2e（会占 3000）。
2. **开 PR**：本地验证通过后 push 分支并 `gh pr create`（写清用户可感知变化：⌘D/⌘⌥L 真正可用、多选操作条、? 帮助清单更新）。
3. **合并**：仅当 CI **五项全绿**（verify / db-test / e2e-test / sw-e2e / collab-e2e）后才 `gh pr merge --squash --delete-branch`。用 `gh pr checks <号> --watch` 或轮询等 CI，不要结束进程指望通知。CI 失败就修好再推（同一分支普通 push）。
4. **禁止**：force push；直接 push 到 master；杀掉占用 3000/3200 端口的进程；覆盖或重新 clone 仓库。
5. **开 PR 之后**：不要再推只改文档 / PROGRESS 的提交（会重跑 CI）。`PROGRESS.md` **只留本地、不提交**。
6. **合并后回 master**：若未提交文件挡住 checkout，先 `git stash`（必要时 `-u` 仅当挡路），`git checkout master && git pull --ff-only origin master`，再 `git stash pop` 恢复。
7. **额度**：能查额度则约 ≤5% 准备交接，≤3% 或额度/限流报错时立刻停新工作，写本目录 `HANDOFF.md`（目标、分支、HEAD、已完成、未完成、验证、下一步）后退出。若任务比预判难（键盘守卫与编辑态/多选/IME 冲突反复失败），也写 HANDOFF，建议换 **gpt-6-astra**。
8. **git 认证**：若 osxkeychain 挂起，用 `git -c 'credential.helper=!gh auth git-credential' …`。

## 工作区与分支

- 其它 handoff 目录的本地 PROGRESS/未跟踪文件可能挡路：checkout 前必要时 `git stash push`（优先已跟踪；挡路再考虑 `-u`）。
- `git checkout master && git pull --ff-only origin master`，确认含 #465（`3461f11`）或更新。
- `git checkout -b feat/notes-keyboard-shortcuts-pack`
- 需要时 `git stash pop` 恢复无关本地改动。
- 提交只含本任务业务文件 + 可选本目录 `TASK.md`/`PROMPT.md`；**不要**提交 `PROGRESS.md`；其它 `docs/handoff/**` 改动保持未暂存。

## 实现顺序

1. 先读 `TASK.md`，再读：
   - `apps/web/components/editor/block-interaction.ts`（`createBlockKeydownHandlers`）
   - `apps/web/components/editor/block-action-menu.tsx`（`duplicateBlock` / `copyLink`，约 L123–128、L414–446）
   - `apps/web/components/editor/extensions/block-multi-select.ts`（Esc/Del、`getMultiSelectedBlocks`）
   - `apps/web/components/editor/tiptap-editor.tsx`（`blockSelectCount`、`handleKeyDown` 接线、`noteId`）
   - `apps/web/components/layout/global-hotkeys.tsx`（`PAGE_SHORTCUTS`）
   - `apps/web/components/editor/block-utils.ts`（`stripBlockIds`）
   - 对照画布 `docs/handoff/canvas-keyboard-shortcuts-pack-2026-10-19/TASK.md` 的守卫风格（IME、只读、对话框让位）
   把发现记入本目录 `PROGRESS.md`。
2. 抽出 `duplicateTopLevelBlock` / 多块复制 / `copyBlockDeepLink`（+ 可选 `matchNoteEditorShortcut`）并写单测。
3. 扩展 `createBlockKeydownHandlers`：接入 ⌘D、⌘⌥L；options 增加 `noteId`；更新 `block-interaction.test.ts`。
4. `block-action-menu` 改为调用抽出函数；菜单 kbd 与真实绑定一致。
5. 新增多选操作条组件，在 `tiptap-editor` 于 `blockSelectCount > 0` 时渲染；删除/取消复用多选扩展能力。
6. 更新 `PAGE_SHORTCUTS`「笔记详情」与相关测试。
7. 本地 tsc / lint / vitest 全绿 → commit（如 `feat(notes): wire block shortcut keys and multi-select action bar`）→ push → PR → 等 CI 五项绿 → squash 合并 → 同步 master。
8. 每完成一步追加 `PROGRESS.md`（本地 only）。

## 禁止范围

见 TASK.md「约束（硬）」与「明确不做」：不覆盖 ⌘A；不重建 editor；不改 blockId/JSON/revision/队列/角色 RPC/ydoc；不加 transform/contain；不引入新依赖；不碰画布/日历/评论 Button 大一统；不做 API/加载诚实性；不动 `.env`、不写密钥。

## 结束汇报（中文）

先写**用户能感受到的变化**，再写：模型、分支/提交/PR 链接、合并 commit、vitest 概况、CI 结果、遗留事项。
