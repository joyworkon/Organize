# PROGRESS（执行者填写）

## 步骤 1：分支确认与同步（2026-10-17，执行者 ZCode）
- 已读 TASK.md 与 synced-block-click-target-2026-10-17/ 的 PROGRESS.md「步骤 6」、HANDOFF.md。
- `git checkout fix/synced-block-unauthorized-stable`：HEAD 为 `9469a08`，与 origin 同步；工作区除 docs/handoff/*（未跟踪）外干净。
- `git fetch origin master`：origin/master = `0df759d`，与基线一致且已是分支祖先，无需合并。
- 下一步：改 `typeInBlock` 第一行 `toBeEditable`（apps/web/e2e/synced-block.spec.ts 约第 154 行）。

## 步骤 2–3：typeInBlock 第一行 toBeEditable → expect.poll（2026-10-17，执行者 ZCode）

只改 `apps/web/e2e/synced-block.spec.ts` 第 154 行这一处（git diff：15 insertions / 1 deletion，单一 hunk）：

- 原：`await expect(page.locator(".ProseMirror")).toBeEditable({ timeout: 20_000 });`
- 新：`await expect.poll(() => page.evaluate(() => { const el = document.querySelector<HTMLElement>(".ProseMirror"); return !!el && el.isContentEditable; }), { timeout: 20_000 }).toBe(true);`（按文件内 `waitForController` 的多行链式风格排版）
- 与 TASK 原片段的唯一差别：`querySelector<HTMLElement>(...)` 加了类型泛型参数。原因：apps/web/tsconfig.json `include` 覆盖 `**/*.ts` 且 `strict: true`，e2e 目录被 `tsc --noEmit` 检查；`querySelector(".ProseMirror")` 返回 `Element | null`，而 `isContentEditable` 只在 `HTMLElement` 上，原片段会报 "Property 'isContentEditable' does not exist on type 'Element'"。泛型参数是纯类型层面，零运行时差异，语义与 TASK 片段完全一致。
- 旁边加了注释：说明代替者编辑器通过 ready 门 + containText 后被「协作会话定形重建」换成播种锁定的空实例（contenteditable=false）；`.ProseMirror` 无 role=textbox，Playwright `toBeEditable` 对锁定元素立即抛错不重试（引用 run 39048355930 trace 的 40ms / 114ms 证据）。
- 未动：caretClickPoint / caretAtSyncedBlockEnd / 偏移重试 / 焦点守卫 / 七处调用点 / 断言 / 其它 spec / 产品代码 / playwright 配置 / CI workflow；未加 skip/fixme/retry/slow、未加新的固定 waitForTimeout、未新增依赖。
- 备注（未改，留给规划方）：第 60 行 `openNote` 里的旧注释仍写「typeInBlock 的 toBeEditable 会在此窗口空等（PR #313 调查）」，措辞已略过时（现为 expect.poll），但它在 openNote 而非 typeInBlock，按「只改这一处」未碰。

## 步骤 4：本地验证（2026-10-17，执行者 ZCode）

仓库根执行，退出码均为 0：

- `corepack pnpm -C apps/web exec tsc --noEmit` → 退出码 **0**（零输出；确认 `querySelector<HTMLElement>` 泛型让 e2e 文件在 strict 下通过）
- `corepack pnpm -C apps/web lint` → 退出码 **0**（✔ No ESLint warnings or errors）
- `corepack pnpm -C apps/web exec vitest run` → 退出码 **0**，**1920 passed / 2 skipped**（250 files passed / 1 skipped；与基线一致，8.64s）
- 未在本地跑 e2e（遵守 TASK 约束）

## 步骤 5：提交 / push / PR 正文更新（2026-10-17，执行者 ZCode）

- 提交 `f2ee38d test(e2e): wait for editor editability across collab rebuild`（只含 apps/web/e2e/synced-block.spec.ts，15 insertions / 1 deletion；docs/handoff/* 保持未跟踪）。
- `git -c 'credential.helper=!gh auth git-credential' push origin fix/synced-block-unauthorized-stable` 成功（9469a08..f2ee38d）。
- `gh pr edit 378 --body-file /tmp/pr-378-body.md` 成功：在「## 附带保留」之前插入新一节「第 4 个失败签名：toBeEditable 对播种锁定的编辑器瞬发失败（f2ee38d）」——三层机制（产品播种锁+重建 / 测试 ready 门与 containText 在代替者上通过 / Playwright 1.62.1 getReadonly=="error" 瞬发不重试）+ 修法（expect.poll）+ 与 9469a08 无因果 + 产品侧 role=textbox 留后续任务；「验证」里本地一行改为「f2ee38d 上重跑」同数字。其余原文逐字保留（56 行）。
- 下一步：等新 CI run 五项全绿，collab-e2e 首过后单独重跑 2 次。

## 步骤 6：CI 验证（2026-10-17，执行者 ZCode）

run **39051417789**（PR #378，提交 f2ee38d，pull_request 事件，16:54:06Z 创建）：

### 首跑（attempt 1）—— 五项全绿 ✅

- verify 3m19s ✅ / db-test 1m23s ✅ / sw-e2e 4m12s ✅ / e2e-test 7m01s ✅ / **collab-e2e 11m16s ✅**（job 117450608341，16:54:08 → 17:05:24）
- collab-e2e 日志：playwright **16 passed (4.3m)**，目标用例 `[16/16] synced-block.spec.ts:436 无权视角（撤权等价态）` 在列且通过（非 skip）。

### collab-e2e 三次验证协议

| 次 | 方式 | 结果 | 耗时 |
|---|---|---|---|
| 1 | run 39051417789 attempt 1（push 触发） | ✅ 16 passed | 11m16s（job）/ 4.3m（playwright） |
| 2 | `gh run rerun 39051417789 --job 117450608341` → attempt 2，新 job 117453250556 | ✅ 16 passed，目标用例 [16/16] 通过 | 11m23s（job，17:06:56 → 17:18:19）/ 4.4m（playwright） |
| 3 | `gh run rerun 39051417789 --job 117453250556` → attempt 3，新 job 117455911834 | ✅ 16 passed，目标用例 [16/16] 通过 | 10m55s（job，17:19:22 → 17:30:17）/ 4.4m（playwright） |

**三次全过，协议达成。** 三次均为 16 passed / 0 failed / 0 flaky，无重试、无 skip；每次目标用例 `synced-block.spec.ts:436 无权视角` 都作为 [16/16] 正常执行并通过。期间无 infra 类失败，未动用「无关失败重跑一次」条款。

### 合并（2026-10-17，执行者 ZCode）

- 合并前：`gh pr view 378` → state=OPEN、mergeable=MERGEABLE、mergeState=CLEAN、head=f2ee38d，statusCheckRollup 五项 SUCCESS。
- `gh pr merge 378 --squash --delete-branch` 退出码 0：origin/master `0df759d..5758cb2`，本地 master fast-forward；4 files changed（synced-block-sync.ts / .test.ts / synced-block.tsx / e2e/synced-block.spec.ts），164 insertions / 24 deletions。
- 合并提交：**`5758cb2` fix(editor): 无权视角同步块「同步失败」被晚到的挂载拉取降级（collab-e2e flake 根因修复） (#378)**，mergedAt 2026-10-17T17:36:41Z；`git show 5758cb2` 确认含本次 `isContentEditable` poll 改动。
- `git checkout master && git pull origin master` → Already up to date，HEAD = origin/master = 5758cb2。
- 本地与远程 `fix/synced-block-unauthorized-stable` 均已删除；工作区除 docs/handoff/*（未跟踪）外干净。

## 剩余事项（交规划方）

1. 产品侧选项 B：给编辑器 `editorProps.attributes` 补 `role="textbox"`（+ aria-readonly 联动），使 collab.spec / collab-revocation.spec 等处对 `.ProseMirror` 的 `toBeEditable` 守卫恢复 20s 重试语义——另开任务。
2. `apps/web/e2e/synced-block.spec.ts` 第 60 行 openNote 的旧注释仍写「typeInBlock 的 toBeEditable 会在此窗口空等（PR #313 调查）」，措辞已过时（现为 expect.poll），本次按「只改这一处」未动，可随选项 B 一并整理。
3. docs/handoff/* 目录均未跟踪，是否入库由规划方决定。

