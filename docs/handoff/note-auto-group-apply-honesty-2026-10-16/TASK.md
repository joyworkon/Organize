# 任务：自动归组「应用」中途失败要诚实刷新与提示（规划：五狗；执行：ZCode）

仓库 /Users/k/Documents/ZCode/Organize，基线 master `6242f11`（#357 已合并）。只做下面这一件事，不要扩大范围。

## 背景
`migration-plan.md`「笔记列表与树」行；`docs/handoff/codex-resume-2026-10-16/HANDOFF.md` 列表遗留「自动归组」。拖组 UX（#357）、分组加载诚实（#355/#356）、置顶收藏诚实（#354）已合。

现状：`apps/web/components/notes/auto-group-dialog.tsx` 的 `apply()` 在循环里依次 `createNoteGroup` + `moveNotesToGroup`，**全部成功**才 `notifyNoteGroupsChanged()` + 成功 toast；`catch` 只打「应用分组失败」并把 phase 退回 preview。若中途第 N 组失败，前面已写入的分组/归属会留在服务器，但：
1. 不广播刷新 → 列表/分组条仍显示旧 membership；
2. toast 假装「整次失败」，不说明已成功多少。

不改自动归组**算法**（`proposeGroupsLocally` / `/api/notes/auto-group`）、不改预览 UI 大改、不做跨 tab 并发新建（需 DB 唯一约束，另开任务）。

## 目标
让「应用自动分组建议」在**部分成功后失败**时：UI 与服务器一致（刷新），且中文提示如实说明已应用多少、在哪一步失败。全成功路径行为保持不变。

## 执行步骤（按顺序，一步做完再做下一步）
1. `git checkout master && git pull origin master`，确认 HEAD 为 `6242f11` 或更新；`git checkout -b fix/note-auto-group-apply-honesty`。
2. 读并核对真实路径，把「当前 apply 失败时缺什么」写进 `docs/handoff/note-auto-group-apply-honesty-2026-10-16/PROGRESS.md`：
   - `apps/web/components/notes/auto-group-dialog.tsx`（`apply`、`notifyNoteGroupsChanged`、toast）
   - `apps/web/lib/notes/groups.ts`（`createNoteGroup` / `moveNotesToGroup` / `notifyNoteGroupsChanged` 签名，只读）
   - 可选：`apps/web/lib/notes/auto-group.ts`（**不要改算法**）
3. 最小诚实修复（优先可测纯辅助，再接线；改动保持小）：
   a) 从 `apply` 抽出纯函数（建议放 `apps/web/lib/notes/auto-group-apply.ts` 或紧邻 dialog 的同目录 helper）：输入「已成功组数 / 已移动笔记数 / 失败错误」，输出 toast 用的中文 title（及可选 description）。例如全失败：「应用分组失败」；部分成功：「已整理 N 篇到 M 个分组，后续失败」+ 错误信息。文案简洁中文即可，不必咬文嚼字。
   b) 改 `apply`：循环中累计 `appliedGroups` / `movedNotes`；**无论全成功还是中途失败，只要 `movedNotes > 0` 或 `appliedGroups > 0`，就调用 `notifyNoteGroupsChanged()`**，让 hooks/列表刷新。全成功仍用现有成功 toast（可保留「已应用 X 个分组，整理了 Y 篇笔记」）。失败时用 (a) 的诚实文案，`variant: "destructive"`，`setPhase("preview")`。
   c) **勿做**：不改 `proposeGroupsLocally` / AI route；不重做 dialog 布局；不改 `moveNotesToGroup` 语义；不做事务/RPC 原子化（本轮只诚实反馈 + 刷新）；不做跨 tab 并发新建；不改 #357 拖组 UX、#356 loadError 条。
4. 单测：给 (a) 的纯函数写 vitest（至少：全失败、仅创建组后失败、移动部分后失败、全成功文案不误用失败模板）。文件放 `apps/web/lib/notes/auto-group-apply.test.ts`（或与 helper 同目录）。不要为大 mock 整页 Dialog 而测。
5. 本地验证并记录退出码：`corepack pnpm -C apps/web exec tsc --noEmit`、`corepack pnpm -C apps/web lint`、`corepack pnpm -C apps/web exec vitest run`。全部通过才继续。
6. 提交（如 `fix(notes): report partial auto-group apply failures honestly`），只 add 本次代码/测试文件（`docs/handoff/*` 保持未跟踪）；push 分支，`gh pr create`，正文写清问题、改法、测试。等 CI 全绿后 `gh pr merge --squash --delete-branch`，再 `git checkout master && git pull` 同步。CI 失败就看真实日志修；Docker Hub 限流等与改动无关的基础设施失败可重跑该 job；修不了就停下写交接。

## 禁止
不 force push、不直推 master、不改 3000/3200 端口上的服务、不动 .env、不写密钥、不改 DB schema/RLS、不改自动归组算法与 AI API、不做跨 tab 并发新建、不改历史/评论/冲突模块、不做待办/画布。

## 额度与交接（必须遵守）
官方没有「额度降到 3%」的事件钩子，你要自己保证：
- 每完成上面一个步骤，就把进度追加写到 `docs/handoff/note-auto-group-apply-honesty-2026-10-16/PROGRESS.md`（做了什么、当前分支/提交、下一步）。这样随时断掉下一个 Agent 都能接。
- 若你能查到自己的额度，剩余 ≤5% 时开始准备交接，≤3% 时立即停新工作。
- 一旦遇到额度/限流/配额类报错，立刻停止编码，写 `docs/handoff/note-auto-group-apply-honesty-2026-10-16/HANDOFF.md`（目标、分支、HEAD、已完成、未完成、验证结果、下一步）和可直接粘贴的 `PROMPT.md`，然后退出。

## 结束汇报（中文）
做了什么、分支/提交/PR 链接、各验证命令结果、是否合并、剩余事项。
