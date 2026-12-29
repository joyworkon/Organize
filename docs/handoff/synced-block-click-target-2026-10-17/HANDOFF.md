# HANDOFF（2026-10-17，执行者 ZCode 按任务步骤 6 退出）

## 当前状态

- 分支 `fix/synced-block-unauthorized-stable`（本地 = origin）：
  - `ec92d33` fix(editor): keep synced-block sync failure from being downgraded by late mount fetch（产品侧竞态加固 + 3 单测，规划方已决策保留在 PR #378）
  - `9469a08` test(e2e): verify caret lands inside synced block before typing（typeInBlock 点击死区修复，本任务步骤 2–5 的产出）
- **PR #378 未合并**。工作区干净（docs/handoff/* 未跟踪）。
- CI run 39048355930：verify / db-test / sw-e2e / e2e-test ✅，**collab-e2e ❌**（目标用例，新失败签名）。证据与时间线见 PROGRESS.md「步骤 6」；artifact 在本目录 `artifacts-39048355930/`（trace 解包 `trace2/`）。

## 已完成

1. TASK 步骤 1–5 全部完成：typeInBlock 重写（`caretClickPoint` 文字末端坐标 + `caretAtSyncedBlockEnd` 选区校验 + 偏移 [2,-2,1,-6,3] 有界 5 次重试 + 全败显式 throw）；本地 tsc/lint/vitest 全过（1920 passed / 2 skipped 基线）；提交并 push；PR #378 正文已重写（真根因 + attempt 3 证据 + ec92d33 保留理由）。
2. 步骤 6 首跑失败取证完毕（见下）。

## 新失败（第 4 个 flake 签名，与点击死区不同）

**现象**：目标用例 6.4s 内死于 `typeInBlock` 第一行 `toBeEditable`（旧代码逐字未改），报 "Element is not an `<input>`, `<textarea>`, `<select>` or `[contenteditable]` and does not have a role allowing `[aria-readonly]`"。

**根因（三层，均已直证）**：
1. 产品：B 连接空房间（前序用例关页卸载 ydoc）→ 播种租约流（collab-server.log `[seed] grant`）期间 `collabSeedBlocked` 锁编辑器；「协作会话定形后编辑器重建」把有内容的代替者换成空 ydoc 实例。`data-collab-session="ready"`（yjs 空文档首同步即 true）与「编辑器可编辑」之间存在窗口。
2. 测试：openNote 的 ready 门 + containText 都能在代替者编辑器上通过，随后 40ms 内编辑器被换成锁定空实例（trace：256821 contenteditable=true+同步块在 → 256861 contenteditable=false+空文档无块）。
3. Playwright 1.62.1：`toBeEditable` 对 `contenteditable="false"` 且**无 role=textbox** 的元素走 `getReadonly()=="error"` → **立即抛错不重试**（本 app 的 ProseMirror div 恰好没有 role）。本应「等播种锁释放」的守卫在最需要等的场景瞬发失败。

**与 9469a08 无因果**：失败行先于新逻辑执行；机制只需既有产品行为。回滚不能消除。非 infra 类失败，故按 TASK「目标用例失败→停止」执行，未重跑。

## 下一步（规划方决策，三选项）

- **A. 测试侧（在原任务「只改 typeInBlock」授权内）**：把 `toBeEditable` 换成真正会重试的等待，如 `expect.poll(() => page.evaluate(() => document.querySelector(".ProseMirror")?.isContentEditable === true), { timeout: 20_000 })`——播种锁释放/编辑器重建后自然通过；配合现有「段落到 beVisible + 光标校验重试」即可覆盖重建窗口。语义等同原守卫意图（等可编辑，防输入被拒收），不属于放宽断言。
- **B. 产品侧（超出原任务授权，需新任务）**：给编辑器 `editorProps.attributes` 补 `role="textbox"`（+ aria-readonly 联动）。收益：a11y 正确化，且让所有 spec 里对 `.ProseMirror` 的 `toBeEditable` 守卫恢复 20s 重试语义（collab.spec / collab-revocation.spec 等同类暴露一并修掉）。
- **C. 仅重跑**：不建议——窗口真实存在，重跑只是运气。
- 推荐 A（或 A+B）。执行者拿 A 即可在原分支追加一个小提交，然后走「五项全绿 + collab-e2e 首过后再单独重跑 2 次、共 3 次通过」协议，合并 PR #378。

## 环境备忘

- push 若遇 osxkeychain 挂起：`git -c 'credential.helper=!gh auth git-credential' push origin fix/synced-block-unauthorized-stable`（本次已验证可用）。
- collab-e2e job 单独重跑：`gh run rerun 39048355930 --job 117441565480`（如走选项 C；新 push 会产生新 run，需要新的 run/job id）。
