# 任务：分享对话框在角色未判定时默认 owner（规划：五狗；执行：Kimi K3Max）

**执行 Agent：Kimi（`kimi-code/k3` + thinking.effort=max，即 K3Max）**。Codex 约到 2026-10-22 前不可用。难度：小补丁（对话框加载态 + notes/library 两处去掉 `?? "owner"`）。

仓库 `/Users/k/Documents/ZCode/Organize`，基线 master `88924f1`（#435 notes-role-load-honesty 已由 Kimi K3Max 合并）。只做下面这件事，不要扩大范围。

## 背景
`docs/design/migration-plan.md` 测试矩阵「data & network」：角色正确、状态配文字、不假装成功。#433/#434/#435 已修 resource_role **失败**伪装；规划方留下的下一项是 **加载中** 默认值：

1. **属实（请复核）**。`ResourceShareDialog` 的 `myRole: CollabRole` 且 `isOwner = myRole === "owner"`。
   - `apps/web/app/(main)/notes/[id]/page.tsx` 约 1892 行：`myRole={noteRole ?? "owner"}`
   - `apps/web/app/(main)/library/[id]/page.tsx` 约 1652 行：`myRole={readingRole ?? "owner"}`
   - `noteRole` / `readingRole` 初始为 `null`（未判定）。分享按钮（笔记页约 1631 行；文章页更多菜单）**不**等角色加载完就可打开对话框。
   - 因此协作者在 RPC 返回前打开分享面板时，会被当成 **属主**：看到 `OwnerShareSections`（授权/邀请/公开链接/移交），把「角色还在加载」伪装成「你是所有者」。属主路径碰巧正确，但协作者路径在窗口期内不安全且不诚实。
2. 页面级 `deriveNotePageCapabilities(null)` 故意保持加载期可编辑（既有行为）——**本任务不改** capabilities / 正文编辑门闩。
3. #434/#435 已交付的 `roleUnverified` / `onRetryRole` **保留**；本任务管的是「还没判定」≠「判定失败」。

## 目标
1. **改** `apps/web/components/share/resource-share-dialog.tsx`：
   - 将 `myRole` 类型改为 `CollabRole | null`（或等价：允许 null 表示未判定）。
   - 当 `myRole === null`：标题/描述诚实（例如描述「正在确认你的权限…」或等价中文）；**不要**渲染 `OwnerShareSections`；**不要**渲染协作者只读说明里暗示「你已是协作者」的最终态文案（可用简短加载提示替代）。可选：若调用方传了 `onRetryRole`，加载中一般不必显示失败重试条（`roleUnverified` 仍只在失败时为真）。
   - 当 `myRole` 为 `"owner" | "editor" | "viewer"`：行为与现网一致（含已有 `roleUnverified` 提示）。
2. **改** 两处调用，去掉加载中默认 owner：
   - notes：`myRole={noteRole}`（不要 `?? "owner"`）
   - library：`myRole={readingRole}`（不要 `?? "owner"`）
   - 继续传既有 `roleUnverified` / `onRetryRole`。
3. **单测（推荐小纯函数或对话框行为测，保持最小）**：若你把「null → 加载态 / 非 null → isOwner 判定」抽成纯函数，补 3–5 个 vitest；也可以只改组件并靠类型 + 全量 vitest。不要上 e2e。
4. **勿做**：不改 `deriveNotePageCapabilities`、正文编辑门闩、`resource-role-load.ts`、`roles.ts`、shared-notes-*、mock-client、e2e、`globals.css`；不新增依赖；不改 `/api/share*`；不做「失败伪装」以外的分享业务重构。

## 执行步骤（按顺序）
1. `git checkout master && git pull origin master`（osxkeychain 挂起就用 `git -c 'credential.helper=!gh auth git-credential' pull origin master`），确认 HEAD 为 `88924f1` 或更新；`git checkout -b fix/share-dialog-role-pending-honesty`。**提交时只 add 本任务业务文件与本目录 PROGRESS.md**；其它未跟踪 `docs/handoff/*` 及别的目录未提交的 PROGRESS.md 改动保持不动。
2. 核对背景 1 是否属实，写入 PROGRESS.md。若已修好则说明并停止。
3. 改 resource-share-dialog.tsx + notes/[id]/page.tsx + library/[id]/page.tsx（及可选最小单测）。
4. 本地验证（仓库根目录）：
   - `corepack pnpm -C apps/web exec tsc --noEmit`
   - `corepack pnpm -C apps/web lint`
   - `corepack pnpm -C apps/web exec vitest run`（全量）
   记录退出码与 vitest 数（基线 **2232 passed / 2 skipped**；若新增单测则相应 +N）。不在本地跑 e2e。
5. 提交 → push → `gh pr create` → 等 CI 五项（verify / db-test / e2e-test / sw-e2e / collab-e2e）全绿 → `gh pr merge --squash --delete-branch` → 本地切回 master 并 pull；确认远端特性分支已删（未删就 `git push origin --delete fix/share-dialog-role-pending-honesty`）。不 force push、不直推 master。每步追加 PROGRESS.md。CI 失败就看日志修复再普通 push；同一失败修两次仍不行写 HANDOFF.md 退出。gh 偶发 EOF 间隔重试。切分支被本地 PROGRESS.md 卡住：先 stash 本文件，最后 stash pop。
6. **合并后不要再开只改 PROGRESS.md 的文档 PR**：最终状态写本地 PROGRESS.md（保持未提交），然后**退出进程**。

## 完成定义
- PR 已 squash 合并进 master，本地 master 已同步，远端分支已删，进程已退出。
- `myRole={null}` 时分享对话框不再展示属主管理区；notes/library 不再用 `?? "owner"` 填加载空洞。
- 已判定的 owner/editor/viewer 与 `roleUnverified` 行为保持；未改勿做清单文件。
- tsc / lint / vitest 全绿；CI 五项全绿。

## 额度/限流
若额度剩约 3% 或遇限流/配额报错：写 HANDOFF.md + PROMPT.md（已完成/未完成步骤、确切文件与命令）后退出。
