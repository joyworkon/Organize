# 执行进度

## 步骤 1：同步与建分支（2026-10-17）
- 已读取 HANDOFF.md / TASK.md；严格限定本次 flake 排查范围。
- 工作区 tracked 干净；原有 docs/handoff/* 未跟踪，保留原样。
- git checkout master、通过 gh credential helper pull 成功，master 为 0df759dadf6634721eba1144f4b6558c3e9fcce5。
- 已建立 fix/synced-block-unauthorized-stable，当前 HEAD 同上。
- 工具目录无五小时/周额度查询工具，两项剩余额度未知；遇到额度/限流/配额报错即交接退出。
- TASK 指定 gpt-6-astra；当前会话工具未提供模型标识查询或切换，不能核实实际底层模型，执行身份为 Codex。
- 下一步：下载 #377 与 #368 失败证据。

## 步骤 2：历史取证
- #377 run 39038093765：默认 --log-failed 退出 0 但为空（最新 attempt 已成功）；另取 --attempt 1 --log-failed，失败日志保存 run-39038093765-attempt-1-failed.log。
- #368 由 gh pr checks 368 定位 run 39019147976；首跑失败日志保存 run-39019147976-attempt-1-failed.log。两次均在 synced-block.spec.ts:357 等待「同步失败」15s 超时，element(s) not found；各 15 passed / 1 failed。
- 两次 gh run download 均成功，分别保存 artifacts-39038093765/、artifacts-39019147976/；artifact 实际只有 tmp/web-server.log 和 tmp/collab-server.log，没有 playwright-report、error-context 或 trace。
- CI 上传列表含 playwright-report 与 .tmp-e2e，但失败日志指向 test-results/.../error-context.md、trace.zip，未在下载中获取。按任务约束不改 workflow/config。
- web-server.log 只有启动与配置 warning，无 HTTP 请求日志。历史证据不能确定 pageB 实际工具栏文字、PATCH 是否发出或 HTTP 状态码；不能把猜测写成已证实。
- 分支 fix/synced-block-unauthorized-stable，HEAD 0df759d，无代码改动。下一步：读调用链与状态机，形成可核实根因判断。

## 步骤 3：读码与根因判断（2026-10-17，执行者 ZCode）

读过的代码：`apps/web/e2e/synced-block.spec.ts`（openNote/typeInBlock/toolbarStatus/目标用例 343–366）、`components/editor/extensions/synced-block.tsx`、`components/editor/extensions/synced-block-sync.ts`、`app/api/synced-blocks/route.ts`（GET 集合）、`app/api/synced-blocks/[id]/route.ts`（PATCH）、`supabase/migrations/073_synced_blocks_revision.sql`（synced_block_patch RPC）、`app/(main)/notes/[id]/page.tsx` 与 `hooks/use-note-collab.ts`（collab 会话/ready 语义）、`scripts/seed-synced-block-e2e.mjs`。

先回答 TASK 的三个问题：

1. **B 打开 note1 后块初始加载（GET）在无权时进入什么状态？输入会不会丢？**
   B 对 note1 是 workspace editor（seed 的 resource_acl），但 `synced_blocks.user_id = A`。GET 走集合路由 `/api/synced-blocks?ids=`，其查询显式 `.eq("user_id", B)` 且叠加 RLS → 返回 `[]` → `fetchSyncedBlock` 判 `not-found` → 挂载 effect 走 `setStatus(result.reason === "not-found" ? "saved" : "error")` 的 **saved** 分支：沿用本地内容（ydoc 快照，含「同步块服务端第一段」，断言 353 因此成立），不做任何远端覆盖。`typeInBlock` 的输入**不会丢**：transaction 监听器（setPending + scheduleFlush）完全独立于挂载 effect，且 typeInBlock 已显式校验焦点进编辑器。

2. **PATCH 404 之后状态机是否一定落到「同步失败」？**
   PATCH 走 073 的 `synced_block_patch`（security definer，WHERE `id = p_id and user_id = auth.uid()`）；B 不可见行 → UPDATE 0 行 → 回查 SELECT 也 0 行 → 返回 `{status:'not_found'}` → 路由回 **404** `{error:"同步区块不存在"}` → `patchSyncedBlock` 归类 `{ok:false, reason:"http", status:404}` → `flushToServer` 非 conflict 分支 → `setStatus("error")` → 工具栏「同步失败 + 重试」。**正常时序下确实会显示**，没有别的文字分支。

3. **真正的竞态（已核实代码路径，非猜测）：挂载 GET 晚到把 error 冲掉。**
   挂载 effect 是 `await getSyncedUserId()`（内部 `createClient().auth.getUser()` 网络调用）→ `fetchSyncedBlock` 的异步链；慢机/高负载下整条链可能晚于「输入 → 1s 防抖 → PATCH 404 → setStatus("error")」才完成。而 `!result.ok` 分支的 `setStatus(... "saved")` 是**无条件覆盖**：error 被降级成 saved（pending 仍在 → dirty）→ 工具栏只剩「待同步」，「同步失败」与重试按钮消失且不再自动重试 → 357 行 15s 内 element(s) not found。佐证：`use-note-collab.ts` 228 行附近有项目自己的记录「本地 Auth 偶发 15s+ 不返回」；两次失败都是 16 个用例串行跑完 4.5 分钟后的最后一个用例（runner 高负载），重跑即绿。由于 CI artifact 没有 playwright trace，无法逐帧确认两次失败瞬时工具栏文字，此为「代码路径已证实 + 间接证据吻合」的结论，不是日志直证。
   产品语义上这就是「失败态被静默降级」——无权/已删除视角下 PATCH 失败的如实提示会被挂载链的迟到响应抹掉，属于本任务要防的假成功类问题，因此按「产品 bug」路径修（TASK 步骤 4 第二支），不改测试。

结论：最小修复 = not-found 的挂载结论不得降级已定形的 error/conflict/stale（函数式 setStatus 守卫），把判定抽成 `synced-block-sync.ts` 纯函数并补 vitest 单测；测试断言与其它 spec 不动。

## 步骤 4：最小修复（2026-10-17，执行者 ZCode）

按「产品 bug」路径修，改动 3 个文件（`git diff --stat` 共 50 insertions / 3 deletions）：

1. `components/editor/extensions/synced-block-sync.ts`：新增 `SyncedBlockUiStatus` 类型（组件 useState 的类型源）与纯函数 `mountFetchFailureStatus(reason, prev)`——not-found 的「沿用本地」不降级已定形的 error/conflict/stale；http/network/shape 仍一律 error（原行为）。判定抽到 sync 模块是沿用该文件头注释「独立于 React 组件以便行为测试」的既有模式。
2. `components/editor/extensions/synced-block.tsx`：挂载 effect 的 `!result.ok` 分支由无条件 `setStatus(...)` 改为函数式 `setStatus((prev) => mountFetchFailureStatus(result.reason, prev))`；本地 `type SyncedStatus` 改为引用 `SyncedBlockUiStatus`。React 函数式更新按提交顺序组合，能正确看到 PATCH 失败先落定的 error。其余状态机分支一律未动。
3. `components/editor/extensions/synced-block-sync.test.ts`：新增 describe「mountFetchFailureStatus」3 条用例（not-found 正常收敛 / not-found 不降级 error·conflict·stale / 其余失败一律 error）。

测试断言未放宽：synced-block.spec.ts 未改一行；无 skip/fixme/retry/slow/waitForTimeout；未动其它 spec、playwright 配置、CI workflow、DB/RLS/RPC、collab-server、globals.css、依赖。

## 步骤 5：本地验证（2026-10-17，执行者 ZCode）

- `corepack pnpm -C apps/web exec tsc --noEmit` → 退出码 0
- `corepack pnpm -C apps/web lint` → 退出码 0（No ESLint warnings or errors）
- `corepack pnpm -C apps/web exec vitest run` → 退出码 0，**1920 passed / 2 skipped**（基线 1917 + 本次新增 3 条）
- 未在本地跑 e2e（遵守约束，交给 CI）

## 步骤 6：提交 / push / PR（2026-10-17，执行者 ZCode）

- 提交 `ec92d33 fix(editor): keep synced-block sync failure from being downgraded by late mount fetch`（只含 3 个目标文件）。
- `git -c 'credential.helper=!gh auth git-credential' push -u origin fix/synced-block-unauthorized-stable` 成功；**PR #378** 已开（正文含两次失败证据、根因、改法、不放宽断言的理由）。
- docs/handoff/* 保持未跟踪。

## 步骤 7：CI 验证 —— 第 3 次 collab-e2e 失败，按 TASK 规则停止（2026-10-17，执行者 ZCode）

run 39042899976（PR #378）：

- 首跑：verify 3m33s ✅ / db-test 2m28s ✅ / sw-e2e 3m46s ✅ / e2e-test 8m44s ✅ / **collab-e2e 11m30s ✅**（job 117425794159）
- 重跑 1（attempt 2，job 117429236341）：**collab-e2e 12m06s ✅**（15:13:21→15:25:27）
- 重跑 2（attempt 3，job 117432524932）：**collab-e2e ❌ 8m33s**（15:29:03→15:37:36）——失败正是目标用例 synced-block.spec.ts:343，同为 357 行「同步失败」15s element(s) not found，其余 15 个用例通过。

按 TASK 步骤 7 规则停止修复、取证交接。**本次 artifact 首次包含完整 playwright trace + error-context**（已下载到本目录 `artifacts-39042899976/collab-e2e-diagnostics/.../playwright-report/`，trace 已解包到 `data/trace-extract/`）。

### 新证据（attempt 3 失败，1-trace.trace = pageB）

1. **输入落点错误**：error-context aria 快照显示「乙越权改动·mvck6iug」被**前插到文档第一段「页面引导段落」开头**（`paragraph: 乙越权改动·mvck6iug页面引导段落`），同步块内容里没有 B 的改动。
2. **零 PATCH**：pageB 的 HAR 只有一条 synced-blocks 请求——挂载 GET（200，B 视角空数组，15:37:05.717 才发出，晚于点击）。块从未被编辑 → 无 pending、无防抖 flush、无 PATCH → 状态机停在挂载 not-found 的 `saved`（无状态 span）→「同步失败」永不出现 → 15s 超时。**与状态机/挂载竞态无关：这次连 PATCH 都没发生。**
3. **点击几何（trace mouseClick 参数 + 帧像素分析）**：唯一一次 mouseClick 在视口 (x=1089, y=508.75)。像素扫描（帧缩放 0.625，阈值 r<205）显示正文列 x≈451–1097，长末段换行为两行：第一行 y 461–478 延伸到 x≈1082（满行），**末行 y 490–506 只到 x≈611（短行）**。点击点 = `boundingBox` 右下角内收 (right-8, bottom-4)，落在**末行文字右侧/下方的段落盒尾部空白**（末行文字右端 611、底部 506，点击点在 (1089, 508.75)）——盒子测量完全正确，是「点盒子右下角」策略本身在**末行为短行**时必然落空。
4. **焦点守卫拦不住**：点击后 activeElement 是 ProseMirror（evaluate 返回 true，循环一次就通过），但光标位置错——守卫只验证焦点在编辑器，不验证选区在同步块内。
5. **为何时好时坏**：末行是否为短行取决于累积文本的换行几何；累积文本 = 固定短语 + 每轮 `Date.now().toString(36)` 的 RUN 后缀（长度随时间变化）。末行接近满行时点击命中行尾 → 用例通过；末行为短行时点击进死区 → 光标被 Chromium/ProseMirror 解析到别处（本局为文档开头）→ 必然失败。重跑换新 RUN → 几何重排 → 通常通过。#368/#377 两次失败同签名，同一机制。

### 修正后的根因结论

- **本次 flake 的直接根因是测试辅助函数 `typeInBlock` 的坐标点击策略死区**（测试侧问题），不是产品状态机问题，也不是我步骤 3–4 修的挂载竞态。
- 步骤 3–4 修的「挂载 GET 晚到降级 error」仍是**真实存在且值得保留**的独立竞态：本局时序里挂载 GET 开始于 15:37:05.717，与防抖 PATCH（typing 后 1s ≈ 15:37:05.5）几乎同时——若点击成功，旧代码在完全相同的时序下会把 PATCH 404 的 error 降级成 saved，守卫恰好救场。但它不是已观察到的三次失败的原因。
- 修复方向（供规划方决策，本次未实施）：`typeInBlock` 需要消除「盒子右下角空白死区」——例如点击后校验选区确在同步块内（`page.evaluate` 检查 selection anchorNode 落在 `[data-synced-id]` 内 / editor.state.selection 范围），不在则换目标点重试（如末行文字末端坐标、或段落中部点击后用键盘移动到段尾）；校验通过才 `keyboard.type`。产品侧无需改动（点击空白处光标落点是 Chromium/PM 的 caret 解析行为）。

## 交接（2026-10-17 10:45 EDT，规划方记录）
- Codex（gpt-6-astra）约 10:24 EDT 报 usage limit（恢复时间 Oct 22 9:24 AM），停在步骤 2 之后，未改代码。
- 改由 ZCode 接手，从步骤 3 继续；见 HANDOFF.md / PROMPT.md。
