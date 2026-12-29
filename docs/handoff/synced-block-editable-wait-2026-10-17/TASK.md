# 任务：synced-block.spec.ts 的 typeInBlock 改为真正等待编辑器可编辑（承接 synced-block-click-target-2026-10-17，HANDOFF 选项 A）（规划：五狗；执行：ZCode）

> 执行 Agent：ZCode（Codex 撞 ChatGPT usage limit，Oct 22 9:24 AM 前不可用）。若 ZCode 因额度/限流停下，写本目录 HANDOFF.md + PROMPT.md 后退出，规划方会换 Kimi。
> 难度：小（测试辅助函数一行等待替换 + CI 三次验证）；按 Codex 规则相当于 gpt-6.1-sol 档。

仓库 /Users/k/Documents/ZCode/Organize。**继续用已有分支 `fix/synced-block-unauthorized-stable`（HEAD 9469a08）和已开的 PR #378**，不新开分支/PR。

## 背景（已证实，不要重复排查）
先读 `docs/handoff/synced-block-click-target-2026-10-17/` 的 PROGRESS.md「步骤 6」和 HANDOFF.md。结论：run 39048355930 的 collab-e2e 中，目标用例死于 `typeInBlock` 第一行 `toBeEditable`：B 连空房间走播种租约，containText 通过后 40ms 编辑器被「协作会话定形重建」换成 contenteditable=false 的空实例；Playwright 1.62.1 的 `toBeEditable` 对无 role=textbox 的锁定元素立即抛错、不重试。规划方决策：走选项 A（测试侧真正等待），选项 B（产品侧 role=textbox）以后另开任务。

## 执行步骤（按顺序，每步完成后写本目录 PROGRESS.md）
1. `git checkout fix/synced-block-unauthorized-stable && git status`，确认 HEAD 为 `9469a08`、工作区除 docs/handoff/* 外干净。`git fetch origin master`，若 master 比 `0df759d` 新，用 `git merge origin/master`（不 rebase、不 force push）。
2. 把 `apps/web/e2e/synced-block.spec.ts` 里 `typeInBlock` 第一行 `toBeEditable`（约 154 行）换成会重试的等待：
   `await expect.poll(() => page.evaluate(() => { const el = document.querySelector(".ProseMirror"); return !!el && el.isContentEditable; }), { timeout: 20_000 }).toBe(true);`
   并在旁边加一句注释说明原因（重建 + 播种锁窗口；toBeEditable 对无 role 的锁定元素瞬发失败）。只改这一处；caretClickPoint / caretAtSyncedBlockEnd / 偏移重试 / 焦点守卫与七处调用语义不动。若 poll 通过后编辑器被重建导致后续点击/选区校验失败，现有有界重试应能覆盖；不要额外扩大改动。
3. 不改断言、不改其它 spec、不改产品代码、不加 skip/fixme/retry/slow、不加新的固定 waitForTimeout、不改 playwright 配置与 CI workflow、不新增依赖。
4. 本地验证（仓库根）：`corepack pnpm -C apps/web exec tsc --noEmit`、`corepack pnpm -C apps/web lint`、`corepack pnpm -C apps/web exec vitest run`（基线 1920 passed / 2 skipped），记录退出码。不在本地跑 e2e。
5. 提交 `test(e2e): wait for editor editability across collab rebuild`（只 add apps/web/e2e/synced-block.spec.ts，docs/handoff/* 保持未跟踪），push（osxkeychain 挂起就 `git -c 'credential.helper=!gh auth git-credential' push origin fix/synced-block-unauthorized-stable`），`gh pr edit 378 --body-file ...` 在正文补一段新签名与修法（保留已有内容）。
6. CI：等新 run 五项（verify / db-test / sw-e2e / e2e-test / collab-e2e）全绿；collab-e2e 首过后再单独重跑该 job 2 次（`gh run rerun <run-id> --job <collab-e2e job id>`，每次等结束），3 次全过才算修好，每次耗时与结果写 PROGRESS.md。然后 `gh pr merge 378 --squash --delete-branch`，`git checkout master && git pull origin master`，确认 master 含合并提交。
   - 目标用例或同 spec 其它用例任一次失败：不要硬凑，下载 artifact 取证，写 PROGRESS.md + HANDOFF.md 后退出，交规划方。
   - 与改动无关的失败（Docker Hub 限流等）可重跑该 job 一次，写明依据。
7. 遇额度/限流/配额报错或额度剩约 3%：立即停，写本目录 HANDOFF.md（当前状态、已做、下一步）和 PROMPT.md（下一个执行者可直接粘贴的提示）后退出。

## 禁止
不 force push、不直推 master、不改全局 git 配置、不 add docs/handoff/*、不扩大范围。

## 结束汇报（中文）
改了什么、本地验证、三次 collab-e2e 结果、PR #378 是否合并及合并提交、剩余事项。
