# 任务：修掉工作台「回顾日期输入」e2e 用例在 768px 断点的时序 flake（规划：五狗；执行：ZCode）

仓库 /Users/k/Documents/ZCode/Organize，基线 master `536ddab`（#365 已合并）。只做下面这一件事，不要扩大范围。

## 背景
已登记的遗留项（见 `docs/handoff/note-backlinks-related-load-honesty-2026-10-16/PROGRESS.md` 第 73–86 行）：
`apps/web/e2e/dashboard-workflows.spec.ts` 第 62 行的用例「回顾日期输入遵循手机触控和桌面密度，最窄屏幕不溢出」，在 PR #362 的 CI 里 `width=768`（md 断点）那一轮读到 `document.documentElement.scrollWidth` = 804 > 768，原跑和 retry #1 都失败，整 job 重跑后通过。改动本身与工作台无关，判定为时序 flake：用例在 `page.setViewportSize` 后**立即**读 `boundingBox()`、`getComputedStyle` 和 `scrollWidth`，没有等断点切换后的布局稳定。

## 目标
只改这个 e2e 用例，让每个宽度下的布局断言在「布局稳定后」再判定，**不放宽任何阈值**（高度 44/32、字号 16px/14px、不溢出、手机下三个按钮同一行且在输入框下方，全部保持原值）。生产代码、CSS 一律不改。

## 执行步骤（按顺序，一步做完再做下一步）
1. `git checkout master && git pull origin master`，确认 HEAD 为 `536ddab` 或更新；`git checkout -b test/dashboard-review-picker-layout-stable`。
2. 读 `apps/web/e2e/dashboard-workflows.spec.ts` 第 62–82 行左右的这个用例，核对「setViewportSize 后立即读布局」是否属实，写进 `docs/handoff/dashboard-review-picker-layout-flake-2026-10-17/PROGRESS.md`。顺便看一眼 768px（md）断点下工作台页面是否有明显会持续超宽的元素（只看，不改），把结论也写进 PROGRESS.md。
3. 最小修复（只动这一个用例）：
   - 每次 `setViewportSize` 之后，先用 `await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)` 等到不溢出；
   - 输入框高度、字号也改成 `expect.poll(...)` 等到目标值（如 `await expect.poll(async () => (await picker.boundingBox())!.height).toBe(width < 768 ? 44 : 32)`、字号同理）；
   - 布局稳定后再读一次 `bounds` 做 x 范围断言；`width < 768` 分支里三个按钮的位置断言也可包进 `await expect(async () => { ... }).toPass()`。
   - 写法参考仓库里已有的 `expect.poll` 用法（如 `e2e/canvas-editing.spec.ts`、`e2e/library-unified.spec.ts`）。
   - **勿做**：不改任何阈值和断言含义，不删宽度，不加 `test.retry`/`test.slow`/固定 `waitForTimeout`，不改其它用例、其它 spec、playwright 配置、生产代码、CSS。
4. 本地验证并记录退出码：`corepack pnpm -C apps/web exec tsc --noEmit`、`corepack pnpm -C apps/web lint`。**不要在本地跑 e2e**（会占用 3000 端口上的服务），e2e 交给 CI 的 `e2e-test` job 验证。
5. 提交（如 `test(e2e): wait for layout to settle in review date picker breakpoint check`），只 add 这个 spec 文件（`docs/handoff/*` 保持未跟踪）；push 分支，`gh pr create`，正文写清问题（#362 CI 中 768px 读到 scrollWidth 804）、改法、为什么不放宽阈值。等 CI 五项（verify/db-test/e2e-test/sw-e2e/collab-e2e）全绿后 `gh pr merge --squash --delete-branch`，再 `git checkout master && git pull` 同步。
   - 如果 `e2e-test` 里**这个用例**仍失败且 poll 超时（说明 768px 下是真实持续溢出，不是时序问题）：不要改生产代码去修，停下来把失败日志要点、超宽数值写进 PROGRESS.md 和 HANDOFF.md，然后退出，交给规划方决定。
   - 其它与改动无关的失败（Docker Hub 限流等）可只重跑该 job 一次，并在 PROGRESS.md 写明判定依据；修不了就停下写交接。

## 禁止
不 force push、不直推 master、不改 3000/3200 端口上的服务、不动 .env、不写密钥、不改 DB schema/RLS、不改任何 RPC SQL、不改生产代码和 CSS。

## 额度与交接（必须遵守）
官方没有「额度降到 3%」的事件钩子，你要自己保证：
- 每完成上面一个步骤，就把进度追加写到 `docs/handoff/dashboard-review-picker-layout-flake-2026-10-17/PROGRESS.md`（做了什么、当前分支/提交、下一步）。这样随时断掉下一个 Agent 都能接。
- 若你能查到自己的额度，剩余 ≤5% 时开始准备交接，≤3% 时立即停新工作。
- 一旦遇到额度/限流/配额类报错，立刻停止编码，写 `docs/handoff/dashboard-review-picker-layout-flake-2026-10-17/HANDOFF.md`（目标、分支、HEAD、已完成、未完成、验证结果、下一步）和可直接粘贴的 `PROMPT.md`，然后退出。（BigModel 504 Gateway Timeout 是可重试的网络错误，不算额度问题。）

## 结束汇报（中文）
做了什么、分支/提交/PR 链接、各验证命令结果、CI 结果、是否合并、剩余事项。
