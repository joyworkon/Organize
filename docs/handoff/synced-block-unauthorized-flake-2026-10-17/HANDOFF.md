# HANDOFF — synced-block-unauthorized-flake-2026-10-17（ZCode 停止点，2026-10-17）

## 状态一览
- 分支 `fix/synced-block-unauthorized-stable`，提交 `ec92d33`（3 文件：synced-block.tsx / synced-block-sync.ts / synced-block-sync.test.ts），已 push，**PR #378 开着、未合并**。
- CI（run 39042899976）：verify / db-test / sw-e2e / e2e-test ✅；collab-e2e 首跑 ✅（11m30s）、重跑 1 ✅（12m06s）、**重跑 2 ❌（8m33s，目标用例 synced-block.spec.ts:343 又失败）**。
- 按 TASK 步骤 7 规则「目标用例任一次仍失败即停」：已停止修复，本文件 + PROGRESS.md「步骤 7」为完整交接。规划方决策前不要再往 PR 上叠改动。

## 已证实的根因（与步骤 3 判断不同，以这个为准）
attempt 3 的 artifact 首次带全量 playwright trace，证据链完整（详见 PROGRESS.md「步骤 7：新证据」）：

1. `typeInBlock` 点击的是末段 `boundingBox` 右下角内收 (right-8, bottom-4)。当末段换行后**末行为短行**时（本局末行文字只到 x≈611，段落盒右边到 ≈1097），点击点 (1089, 508.75) 落在末行文字右侧/下方的**盒子尾部空白**。
2. 该点击虽让 ProseMirror 拿到焦点（焦点守卫只查 activeElement，通过），但光标被解析到文档开头：输入「乙越权改动·RUN」被前插进「页面引导段落」（aria 快照证实）。
3. 同步块从未被编辑 → pageB 零 PATCH（HAR 只有挂载 GET）→ 状态停在 saved（无状态 span）→「同步失败」15s 不出现。
4. 末行长短由累积文本换行几何决定，累积文本含每轮变化的 RUN 后缀（`Date.now().toString(36)`）→ 时好时坏、重跑即绿；#368/#377 同签名同机制。

结论：**flake 直接根因在测试辅助函数的点击死区（测试侧），不在产品状态机。**

## 关于已提交的产品修复（ec92d33）
「挂载 GET 晚到把 error 降级成 saved」是代码里真实存在的另一条竞态（本局时序下若点击成功它恰好会触发：GET 开始于 15:37:05.717，与 typing+1s 的 PATCH 几乎同时），修复本身正确、带 3 条单测、不放宽任何断言。**但它不是已观察到的三次失败的原因**，故按规则停手，是否随本 PR 保留 / 拆分 / 回滚由规划方定。

## 下一步建议（规划方决策）
1. 主修（测试侧）：`typeInBlock` 消除死区——点击后校验选区确在 `[data-synced-id]` 块内（如 `page.evaluate` 查 selection.anchorNode.closest 或 editor.state.selection），不满足则换目标点重试（末行文字末端 / 段中点击+键盘到段尾），校验通过才 `keyboard.type`；断言含义不变。
2. 顺带核实：其它用 `typeInBlock` 的用例（同 spec 内 2/3/4/5/6）同样暴露于此死区，只是各自文本几何不同；修 helper 时保持对它们语义无影响。
3. 决定 ec92d33 的去留；若保留，PR 正文需补充说明它与本次 flake 的关系（独立竞态加固）。
4. 验证路径不变：本地 tsc/lint/vitest + CI 五项 + collab-e2e 共 3 次。

## 本地/远程资产
- 失败 trace 解包：`docs/handoff/synced-block-unauthorized-flake-2026-10-17/artifacts-39042899976/collab-e2e-diagnostics/.../playwright-report/data/trace-extract/`（1-trace.trace = pageB；关键 call：777=mouseClick(1089,508.75)、783=keyboardType、785=失败断言）。
- 历史：`run-39038093765-attempt-1-failed.log`、`run-39019147976-attempt-1-failed.log`、旧 artifacts 目录（只有 server 日志）。
- 本地验证基线：tsc 0 / lint 0 / vitest 1920 passed 2 skipped（基线 1917+3）。
