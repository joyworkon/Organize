你接手 Organize 仓库（/Users/k/Documents/ZCode/Organize）的任务 synced-block-unauthorized-flake-2026-10-17。前两任：Codex（步骤 1–2，额度用尽）、ZCode（步骤 3–7，第三次 collab-e2e 仍失败后按 TASK 规则停止）。**任务回到规划方决策点**，本文件供下一轮执行者直接粘贴使用。

先完整阅读（按序）：
1. docs/handoff/synced-block-unauthorized-flake-2026-10-17/TASK.md —— 任务全文与禁止事项。
2. 同目录 PROGRESS.md —— 步骤 1–7 全记录；**重点读「步骤 7：新证据」与「修正后的根因结论」**。
3. 同目录 HANDOFF.md —— 当前状态、已证实根因、下一步建议。
4. （取证需要时）artifacts-39042899976/…/playwright-report/data/trace-extract/ —— attempt 3 失败的完整 trace 解包。

已证实的事实（不要再重复排查）：
- flake 直接根因 = `typeInBlock` 点击「末段 boundingBox 右下角内收」存在死区：末段换行后末行为短行时，点击落在盒子尾部空白，光标被解析到文档开头，输入进「页面引导段落」，块从未被编辑，pageB 零 PATCH，「同步失败」自然不出现。是否触发取决于每轮 RUN 后缀（Date.now base36）决定的换行几何 → 时好时坏。证据：aria 快照（输入前插第一段）、HAR（零 PATCH）、mouseClick 坐标 (1089,508.75) 与像素级行几何（末行只到 x≈611）。
- PR #378（提交 ec92d33）修的是**另一条真实竞态**（挂载 GET 晚到降级 PATCH error），不是本 flake 的原因；是否保留由规划方定。

当前仓库状态：
- 分支 fix/synced-block-unauthorized-stable（HEAD ec92d33），PR #378 开着未合并；CI 五项首跑全绿，collab-e2e 三次 = ✅/✅/❌（run 39042899976，第三次失败即目标用例）。
- master 在 0df759d 或更新；docs/handoff/* 全部未跟踪，不要 add。

下一轮工作（待规划方确认后执行）：
1. 测试侧主修：typeInBlock 点击后校验选区确在 [data-synced-id] 块内（如 evaluate 查 selection.anchorNode.closest），否则换目标点重试（末行文字末端坐标 / 段中点击+键盘到段尾），通过才 keyboard.type；断言含义不变，同 spec 其它用例语义不得受影响。
2. 决定 ec92d33 去留（保留 / 拆 PR / 回滚），并相应更新 PR #378 正文。
3. 验证：本地 tsc / lint / vitest（基线 1917+3=1920 passed / 2 skipped）；CI 五项 + collab-e2e 共 3 次全过才 `gh pr merge --squash --delete-branch`，然后切回 master 拉最新。
4. 禁止事项与 TASK.md 一致（不放宽断言、不 skip/retry/slow/waitForTimeout、不动其它 spec/配置/CI/DB/collab-server、不本地跑 e2e、不 force push、不直推 master）。
5. 遇额度/限流立即停，更新 HANDOFF.md 和本文件后退出。

结束时用中文汇报：本轮改了什么、三次 collab-e2e 结果、是否合并、剩余事项。
