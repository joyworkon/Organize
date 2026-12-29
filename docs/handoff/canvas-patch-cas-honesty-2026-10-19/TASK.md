# 任务：画布 PATCH 乐观锁失效 + 只改内容会清空标题 + API 诚实性（规划：五狗；执行：Kimi K3Max）

**执行 Agent：Kimi（`kimi-code/k3` + thinking.effort=max，即 K3Max）**。Codex 约到 2026-10-22 前不可用。难度：中（一个 route + 客户端仓库层 + mock shim 对齐 + 单测）。

仓库 `/Users/k/Documents/ZCode/Organize`，基线 master `583adae`（#448 synced-blocks-api-honesty 已由 Kimi K3Max 合并）。只做下面这件事，不要扩大范围。

## 背景（规划方已核查，请逐条复核并写入 PROGRESS.md）
`docs/design/migration-plan.md` 测试矩阵「data & network」：不假装成功、不丢数据。涉及 `apps/web/app/api/canvases/[id]/route.ts`、`apps/web/lib/canvas/repository.ts`、`apps/web/lib/mock/api-shim.ts`（`patchCanvasShim` / `deleteCanvasShim`）。

1. **乐观锁（CAS）实际失效，最要紧**。`lib/canvas/repository.ts` 的 `patchCanvas` 直接 `JSON.stringify(payload)`，payload 键名是 **`expectedRevision`（驼峰）**；而真实路由与 mock shim 都只读 **`body.expected_revision`（下划线）**。结果：`expectedRevision` 永远被当成 null → `canvas_document_patch` RPC 走「无条件覆盖」分支，多标签页/多设备并发编辑时后写者静默覆盖先写者，409 冲突恢复（autosave 的 conflict 分支）从不触发。mock 同样读下划线，所以单测/e2e 也没暴露。
2. **只改内容会把标题清空（真实后端）**。路由 PATCH：`const title = typeof body.title === "string" ? body.title.slice(0,200) : ""`，然后无条件 `p_title: title` 传给 RPC；085 迁移里 RPC `set title = p_title`。`components/library/add-to-canvas-dialog.tsx` 调 `patchCanvas(targetCanvasId, { content, expectedRevision })` **不带 title** → 真实后端把画布标题改成空串并返回 200。mock shim 在 title 缺省时保留原标题，所以 mock 下看不出来（真实与 mock 行为不一致）。
3. **非法 JSON 静默改名为空**。`await request.json().catch(() => ({}))` → body 为 `{}` → content undefined 走「仅改名」分支 + title "" → 把标题清空并 200。
4. **泄露数据库报错**。PATCH 的 RPC 错误与 DELETE 的 `mutate_trash` 错误都是 `NextResponse.json({ error: error.message }, { status: 500 })`。仓库已有 `serverError`（`@/lib/api/error`，GET 已在用）。另请看 RPC 抛的 `22023 Invalid canvas title` 等应落 400 而不是 500（若 `serverError` 已映射 22023 就直接用它，先读 `lib/api/error.ts`）。

## 目标
1. **修 CAS 键名（选一种并在 PROGRESS.md 写理由）**：推荐在 `patchCanvas` 发请求时显式映射为 `{ title, content, expected_revision: payload.expectedRevision }`（与其它路由如同步区块的下划线约定一致）；路由与 shim 继续读 `expected_revision`。**不要**让路由同时接受两种键名造成歧义（除非你核实有别的调用方发驼峰——先 `rg "/api/canvases"` 与 `rg "expectedRevision"` 全仓核对）。
2. **title 缺省时保留原标题**：PATCH 未提供 `title`（undefined）时，路由要用当前行的 title（与 shim 行为一致）——可复用「仅改名」分支已有的读当前行逻辑（同时 select `title, content`），或其它等价最小实现；提供了 title 但不是字符串 → 400 `{ error: "画布标题格式错误" }`。title 与 content 都没提供 → 400 `{ error: "没有可更新的内容" }`（先核对调用方确实不会发空 PATCH）。
3. 非法 JSON / body 不是对象 → 400 `{ error: "请求格式错误" }`，**不调用 RPC**。
4. PATCH 与 DELETE 的 DB/RPC 错误改 `serverError(error)`，不泄露 message。200 / 409 / 404 / 400(内容校验) 的响应形状不变（客户端 `PatchOutcome` 依赖它们）。
5. 建议把「解析 body → 校验 title/content/expected_revision → 结果或错误响应描述」抽成纯函数（如 `apps/web/lib/canvas/api-mutation.ts`），路由与 shim 复用同一组校验，便于单测。
6. **mock shim 对齐**：`patchCanvasShim` 对非对象 body、非字符串 title、空 PATCH 同样 400；继续读 `expected_revision`（修好客户端后 mock 下 CAS 也会真正生效）。
7. **单测**：
   - `lib/canvas/repository` 的 `patchCanvas`：mock `fetch`，断言请求体里是 `expected_revision`（不是 `expectedRevision`），且不带 title 时请求体不含 title 键；409/404/401/400/网络错误映射不变。
   - 纯函数：合法/非法 body、title 缺省/非字符串、content 缺省、两者都缺、expected_revision 非数字当 null。
   - `lib/mock/api-shim.test.ts` 补：带过期 `expected_revision` 的画布 PATCH → 409 且 current.revision；不带 title 的内容 PATCH 后标题不变；空 PATCH → 400。
8. **核对调用方与 e2e**：`app/(main)/canvas/page.tsx`（改名）、`components/canvas/canvas-workspace.tsx`（autosave）、`components/library/add-to-canvas-dialog.tsx`（追加内容）——修好 CAS 后 autosave 的冲突分支会真正被走到，确认 `AutosaveController` 的 conflict 处理与 `markSaved` 逻辑在 revision 正确递增时不会误报冲突（例如改名后 autosave 用的是不是最新 revision——`canvas/page.tsx` 改名用的是 `getCanvas` 刚读到的 revision，正常）。e2e 里 `canvas-editing.spec.ts` 有拦截 PATCH 的用例，若断言请求体键名需要同步更新就做最小改动并在 PROGRESS.md 说明（这是唯一允许改的 e2e 情形）。
9. **勿做**：不改 schema/RLS/迁移（含 `canvas_document_patch` / `mutate_trash` RPC）、`app/api/canvases/route.ts`（列表/新建）、其它 API 路由、画布编辑器渲染逻辑、`globals.css`；不新增依赖。

## 执行步骤（按顺序）
1. `git checkout master && git pull origin master`（osxkeychain 挂起就用 `git -c 'credential.helper=!gh auth git-credential' pull origin master`），确认 HEAD 为 `583adae` 或更新；`git checkout -b fix/canvas-patch-cas-honesty`。**提交时只 add 本任务业务文件与本目录 PROGRESS.md**；其它未跟踪 `docs/handoff/*` 及别的目录未提交的 PROGRESS 改动保持不动。切分支或 `gh pr merge` 切回 master 被本地 dirty handoff 卡住：先 `git stash push -m …`（只 stash 已跟踪改动），最后 stash pop；不要在特性分支上产生本地 merge 提交。
2. 核对背景 1–4 是否属实，写入 PROGRESS.md。若已修好则说明并停止。
3. 按「目标」做最小修改 + 单测。
4. 本地验证（仓库根目录）：
   - `corepack pnpm -C apps/web exec tsc --noEmit`
   - `corepack pnpm -C apps/web lint`
   - `corepack pnpm -C apps/web exec vitest run`（全量）
   记录退出码与 vitest 数（基线 **2337 passed / 2 skipped**，新增单测相应 +N）。不在本地跑 e2e。
5. 提交 → push → `gh pr create` → 等 CI 五项（verify / db-test / e2e-test / sw-e2e / collab-e2e）全绿 → `gh pr merge --squash --delete-branch` → 本地切回 master 并 pull；确认远端特性分支已删（未删就 `git push origin --delete <分支>`）。不 force push、不直推 master。每步追加 PROGRESS.md（**PR 开出后不要再为 PROGRESS.md 单独推提交，免得重跑 CI**）。CI 失败就看日志修复再普通 push；无关 flake 可 `gh run rerun --failed` 一次。canvas 相关 e2e 若失败，先查是不是 CAS 现在真正生效后暴露了客户端 revision 跟踪问题——那属于本任务，要修。
6. **合并后不要再开只改 PROGRESS.md 的文档 PR**：最终状态写本地 PROGRESS.md（保持未提交），然后**退出进程**。

## 完成定义
- PR 已 squash 合并进 master，本地 master 已同步，远端分支已删，进程已退出。
- 画布 PATCH 的乐观锁真正生效（客户端发 `expected_revision`，过期 → 409）；只改内容不再清空标题；非法 JSON / 空 PATCH → 400；不泄露数据库报错。
- 正常改名、autosave、追加到画布流程不受影响；tsc / lint / vitest 全绿；CI 五项全绿。

## 额度/限流
若额度剩约 3% 或遇限流/配额报错：写 HANDOFF.md + PROMPT.md（已完成/未完成步骤、确切文件与命令）后退出。
