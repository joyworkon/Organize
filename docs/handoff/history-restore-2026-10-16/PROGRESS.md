# 进度记录：历史恢复前保全未保存稿

## 2026-10-16 步骤 1 完成

- `git checkout master && git pull origin master`：已是最新，HEAD = `3a64360`（fix(notes): preserve offline drafts and isolate editing sessions (#349)），符合任务基线。
- 已创建并切换到分支 `fix/history-restore-preserve-draft`。
- 工作区仅未跟踪 handoff 文档目录，无已跟踪文件改动；提交时只 add 本次改动文件，防止无关文件混入。

### 下一步

步骤 2：`rg -n "restorePreviewVersion" apps/web` 定位定义与调用点，读
`components/notes/note-history-panel.tsx`、`note-history-preview.tsx`、
`lib/notes/note-save-session.ts`、`hooks/use-note-session.ts`，找现成的 flush 方法。

## 2026-10-16 步骤 2–5 完成（实现 + 测试 + 本地验证全绿）

### 分析结论

- `restorePreviewVersion` 定义于 `apps/web/app/(main)/notes/[id]/page.tsx`（原 1072 行），直接 POST
  `/api/notes/[id]/versions/[versionId]`；服务端 `restore_note_version` RPC 基于服务端当前内容建快照版本，
  客户端 dirty/在途编辑若未先落库即被旧版本覆盖丢失。
- 现成 flush：page 的 `flushSave()`（= `saveSession.flushSaved()`，true = saved/not-needed）；
  dirty/在途判断用 `saveSession.hasPendingWork()`（dirty || savingPromise）。未新写第二套保存逻辑。

### 改动（3 个文件）

1. 新增 `apps/web/lib/notes/history-restore.ts`：纯编排 `flushDraftBeforeHistoryRestore(deps)`，
   有 pending 则 await flush，成功放行；失败/异常返回 false（不恢复、草稿保留、可重试）。副作用全注入。
2. `apps/web/app/(main)/notes/[id]/page.tsx`：`restorePreviewVersion` 在 confirm/POST 之前调用上述函数；
   false 时 toast「当前内容尚未保存，已取消恢复；请先保存或处理冲突后重试」并 return。
   恢复本身的数据协议/revision 顺序/权限未动；useCallback 依赖补 `flushSave`、`saveSession`。
3. 新增 `apps/web/lib/notes/history-restore.test.ts`（4 用例）：a) 无脏稿不触发 flush 直接放行；
   b) 有脏稿 flush 完成前恢复不先行（deferred 顺序断言）；c) flush 网络失败 → 阻断恢复 +
   真实 `createNoteSaveSession` 会话 `isDirty()` 仍 true、`exportSnapshot()` 内容完整；
   d) flushSaved 抛异常同样阻断。

### 本地验证（退出码）

- `corepack pnpm -C apps/web exec tsc --noEmit` → 0
- `corepack pnpm -C apps/web lint` → 0（No ESLint warnings or errors）
- `corepack pnpm -C apps/web exec vitest run` → 0（228 files passed / 1 skipped；1727 tests passed / 2 skipped）

### 当前状态

- 分支 `fix/history-restore-preserve-draft`（基于 master 3a64360），尚未提交。
- 注意：提交只 add 上述 3 个代码文件；docs/handoff/* 目录保持未跟踪（与其他 handoff 惯例一致）。

### 下一步

步骤 6：commit（`fix(notes): flush unsaved draft before restoring history`）→ push → `gh pr create` → CI 绿 → squash 合并 → 同步 master。

## 2026-10-16 任务完成

- 提交 `dc4948c`（3 文件，+163/−1）推到 `fix/history-restore-preserve-draft`，开 PR **#350**。
- CI 首轮 collab-e2e 失败：Docker Hub 拉镜像限流（`toomanyrequests: Data limit exceeded`），与改动无关，重跑该 job 后通过。五项全绿：verify / db-test / e2e-test / sw-e2e / collab-e2e。
- `gh pr merge 350 --squash --delete-branch` 合并，master 快进到 **26c07a1**（fix(notes): flush unsaved draft before restoring history (#350)），本地已同步，特性分支已删。

### 剩余事项

无。范围外遗留（legacy taskItem 回填等）按任务要求未动，留给后续任务。
