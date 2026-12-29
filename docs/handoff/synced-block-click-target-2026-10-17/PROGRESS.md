# PROGRESS（执行者填写）

## 步骤 1：分支确认与同步（2026-10-17，执行者 ZCode）
- 已读 TASK.md 与 synced-block-unauthorized-flake-2026-10-17/PROGRESS.md 的「步骤 7：新证据」「修正后的根因结论」。
- `git checkout fix/synced-block-unauthorized-stable`：HEAD 为 `ec92d33`，与 origin 同步；工作区除 docs/handoff/*（未跟踪）外干净。
- `git fetch origin master`：origin/master = `0df759d`，与基线一致，无需合并。
- 下一步：改 `typeInBlock`（apps/web/e2e/synced-block.spec.ts 约第 76 行）。

## 步骤 2–3：typeInBlock 重写（2026-10-17，执行者 ZCode）

只改 `apps/web/e2e/synced-block.spec.ts` 的 `typeInBlock` + 同文件新增两个小 helper（未动断言/其它 spec/产品代码/ec92d33）：

1. `caretClickPoint(page, offset)`（页内 evaluate）：找块内最后一段最后一个非空文本节点，`Range.selectNodeContents` 后取 `getClientRects()` 最末矩形（= 最后一行文字），点击点 = 该矩形右缘偏移 offset px、垂直居中——坐标必落在文字行内，消除「盒子右下角空白」死区。空段落 / 无矩形退回点段落盒中心。offset 正 = 右缘向左内收，负 = 向右探进行尾空白。块/段不可测（服务端刷新替换节点）返回 null。
2. `caretAtSyncedBlockEnd(page)`（页内 evaluate）：校验 `window.getSelection()` 折叠、anchorNode 在块内最后一段里、且 caret 到段末之间取 Range 的 `toString()` 为空（= 光标确实在段文本末尾，而非仅仅焦点在编辑器）。
3. `typeInBlock`：保留 toBeEditable / toBeVisible 前置；新增 `scrollIntoViewIfNeeded`；偏移数组 `[2, -2, 1, -6, 3]` 有界 5 次尝试，每次「重取坐标 → mouse.click → 校验光标」，成功即停；全部失败 `throw new Error("caret never reached the synced block end (…)")` 显式失败不打字。原「焦点必须在编辑器防按键逃逸（g r 全局快捷键）」守卫与注释意图保留（在光标校验之后、打字之前）。函数顶部注释已更新写明点文字末端的理由与选区校验的理由。未新增固定 waitForTimeout（沿用原循环里既有的 400ms 重试退避；原 boundingBox 缺失时的 500ms 循环随结构移除）。
4. 七处调用点（181/207/209/242/301/332/356 附近）语义不变：仍是「在块内最后一段末尾追加文字」，调用签名未动。

## 步骤 4：本地验证（2026-10-17，执行者 ZCode）

- `corepack pnpm -C apps/web exec tsc --noEmit` → 退出码 0
- `corepack pnpm -C apps/web lint` → 退出码 0（No ESLint warnings or errors）
- `corepack pnpm -C apps/web exec vitest run` → 退出码 0，**1920 passed / 2 skipped**（与基线一致）
- 未在本地跑 e2e（遵守 TASK 约束）

## 步骤 5：提交 / push / PR 正文更新（2026-10-17，执行者 ZCode）

- 提交 `9469a08 test(e2e): verify caret lands inside synced block before typing`（只含 apps/web/e2e/synced-block.spec.ts，99 insertions / 20 deletions；docs/handoff/* 保持未跟踪）。
- `git -c 'credential.helper=!gh auth git-credential' push origin fix/synced-block-unauthorized-stable` 成功（ec92d33..9469a08）。
- `gh pr edit 378 --body-file /tmp/pr-378-body.md` 成功：正文已重写为——真正根因（点击死区 + attempt 3 trace 证据：输入进引导段落 / 零 PATCH / 点击几何 / 焦点守卫拦不住 / RUN 后缀几何解释时好时坏）、测试侧修法（caretClickPoint + caretAtSyncedBlockEnd + 有界偏移重试）、ec92d33 作为同窗口真实竞态加固附带保留（规划方决策不拆）、不放宽断言的理由。
- 下一步：等新 CI run 五项全绿，collab-e2e 首过后单独重跑 2 次。

## 步骤 6：CI 验证 —— 首跑 collab-e2e 失败（新签名），按 TASK 规则停止（2026-10-17，执行者 ZCode）

run **39048355930**（PR #378，提交 9469a08）：

- verify 3m27s ✅ / db-test 1m28s ✅ / sw-e2e 4m2s ✅ / e2e-test 7m54s ✅ / **collab-e2e 8m44s ❌**（job 117441565480）
- 失败用例仍是目标用例（新文件行号 synced-block.spec.ts:422「无权视角」），15 passed / 1 failed，但**失败签名与点击死区完全不同**：死在 `typeInBlock` 第一行 `toBeEditable`（新行号 154 = 旧行号 77，**逐字未改的旧代码**），报 `Element is not an <input>, <textarea>, <select> or [contenteditable] and does not have a role allowing [aria-readonly]`。测试全程仅约 6.4s（16:20:14.0 → 16:20:20.4）。

### 取证（artifact 已存本目录 artifacts-39048355930/，trace 解包 trace2/）

1. **Playwright 匹配器行为（本地 playwright-core@1.62.1 源码核实）**：`toBeEditable` 对「非 input/textarea/select、无 ARIA 只读角色、`isContentEditable=false`」的元素走 `getReadonly()=="error"` 分支 → `createStacklessError` **立即抛错、不进入 20s 重试**。本 app 的 `.ProseMirror` div 没有 `role="textbox"`，所以锁定的编辑器（`contenteditable="false"`）会让该断言瞬发失败而不是等待。
2. **trace 时间线（pageB，monotonic ms）**：goto 笔记页 254707.5 → .ProseMirror waitFor 过（256010）→ collab-ready 过（256564.8）→ `[data-synced-id]` waitFor 过（256714.9）→ containText 过（256821.3）→ **toBeEditable 256861.4 起轮询，256975.9 抛错（仅 114ms）**。全程无导航（error-context.md 里的「工作台首页」快照取错了页——那是登录后停在 `/` 的 pageA；trace frame 快照为准，pageB 一直在笔记页）。
3. **DOM 对比（frame snapshot）**：`after@call@779`（containText 通过时）：`.ProseMirror` `contenteditable="true"` 且 `[data-synced-id]` 在；`before@call@781`（40ms 后 toBeEditable 起）：`.ProseMirror` **`contenteditable="false"`、整份文档只剩一个空段落（trailingBreak）、全页无 `[data-synced-id]`**——编辑器在两断言之间被「协作会话定形重建」换成了空实例。
4. **collab-server.log 尾部**：B（f2bb3858，role: editor）连接 note1 房间时**房间为空**（前序用例都关了页面）→ `[seed] note:…011 grant` → B 按租约用 DB 内容播种（`[ydoc] persisted 1076` bytes）。播种租约落定前 `collabSeedBlocked` 锁编辑（tiptap-editor.tsx 的 A05 D4 门控），`want = editable && !collabSeedBlocked`。
5. **完整因果**：空房 → B 的 provider 与空 ydoc 完成首同步 → `collab.synced=true` → `data-collab-session="ready"`（openNote 门通过）→ 代替者编辑器（可编辑、有内容）满足 containText → 编辑器重建 effect 换入空 ydoc 编辑器 + 播种锁（contenteditable=false）→ `toBeEditable` 首轮轮询撞上锁定元素 → 瞬发抛错。若能等数百 ms（租约 grant → ydoc 回填 → 解锁）即恢复。

### 判定

- **与本次 diff 无因果**：失败行是未改动旧代码，先于任何新逻辑执行；机制只需要既有产品行为（重建 + 播种锁）与匹配器瞬发特性，回滚 9469a08 不能消除该失败模式。这是该 spec 家族暴露出的**第 4 个、更罕见的 flake 签名**（点击死区是另一个）。
- 也**不属于 infra 类**（非 Docker Hub 限流等），按 TASK 步骤 6「目标用例任一次失败：不要硬凑，下载 artifact 取证，写 PROGRESS.md + HANDOFF.md 后退出，交规划方」执行：**未重跑、未合并、未再改代码**。
- 修复选项（测试侧 expect.poll 真等待 / 产品侧 editor 加 role=textbox 使 toBeEditable 恢复重试语义）与授权边界分析见 HANDOFF.md。

### collab-e2e 三次验证协议结果

未进入该阶段（首跑即失败）。三次结果：首跑 ❌（如上），无重跑。
