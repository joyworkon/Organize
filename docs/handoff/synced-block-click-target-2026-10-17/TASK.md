# 任务：修 synced-block.spec.ts 的 typeInBlock 点击死区（承接 synced-block-unauthorized-flake-2026-10-17）（规划：五狗；执行：ZCode）

> 执行 Agent：ZCode（Codex 撞 ChatGPT usage limit，Oct 22 9:24 AM 前不可用）。若 ZCode 也因额度/限流停下，写 HANDOFF.md + PROMPT.md 后退出，规划方会换 Kimi。
> 难度：一般（测试辅助函数修复 + CI 验证）；若按 Codex 规则相当于 gpt-6.1-sol 档。

仓库 /Users/k/Documents/ZCode/Organize。**继续用已有分支 `fix/synced-block-unauthorized-stable` 和已开的 PR #378**，不新开分支/PR。只做下面这一件事。

## 背景（已证实，不要重复排查）
先读 `docs/handoff/synced-block-unauthorized-flake-2026-10-17/PROGRESS.md` 的「步骤 7：新证据」和「修正后的根因结论」。结论：
- flake 根因是 `apps/web/e2e/synced-block.spec.ts` 里 `typeInBlock`（约第 76 行）点「最后一段 boundingBox 右下角内收 (right-8, bottom-4)」。末段换行后末行是短行时，点击落在段落盒尾部空白，光标被解析到文档开头，输入进「页面引导段落」，同步块没被编辑，pageB 零 PATCH，「同步失败」不出现。现有守卫只查焦点在 ProseMirror，不查光标位置。
- 提交 `ec92d33`（挂载 GET 晚到降级 PATCH error 的守卫 + 3 条单测）是另一条真实竞态。**规划方决定：保留在 PR #378 里，不拆、不回滚。**

## 执行步骤（按顺序，每步完成后写本目录 PROGRESS.md）
1. `git checkout fix/synced-block-unauthorized-stable && git status`，确认 HEAD 为 `ec92d33`、工作区除 docs/handoff/* 外干净。`git fetch origin master`，若 master 比 `0df759d` 新，用 `git merge origin/master`（不要 rebase、不要 force push）。
2. 改 `typeInBlock`（只改这个辅助函数，必要时加一个同文件内的小 helper）：
   - 打字前必须确认**光标（selection）确实在目标同步块的最后一段末尾**，而不只是焦点在编辑器。例如 `page.evaluate` 检查 `window.getSelection()` 的 anchorNode 在 `[data-synced-id="${seed.syncedId}"]` 内的最后一个 `p` 里、且 collapsed 在文本末尾。
   - 点击目标改成确定落在文字上的位置，消除「盒子右下角空白」死区。建议（**是建议，需自己核实可行**）：在页面里用 `document.createRange()` 选中最后一段最后一个文本节点的末尾，取 `getClientRects()` 最后一个矩形，点击其右边缘内收 1–2px、垂直居中；空段落时退回点段落盒。点完再验证选区；不满足就重取坐标重试（有界，例如 5 次），全部失败则 `throw new Error(...)` 显式失败，不打字。
   - 保留现有「焦点必须在编辑器、防止按键逃逸到 body 触发全局快捷键」的守卫和注释意图；更新函数顶部注释，写明为什么点最后文字末端、为什么校验选区。
   - 同 spec 第 181/207/209/242/301/332/356 行的调用语义不能变：仍是「在块内最后一段末尾追加文字」。
3. 不改任何断言、不改其它 spec、不改产品代码（ec92d33 保持原样）。**勿做**：不放宽断言、不删用例、不加 `test.skip`/`test.fixme`/`test.retry`/`test.slow`、不加新的固定 `waitForTimeout`（已有的保留即可）、不改 playwright 配置和 CI workflow、不改 DB/RLS/迁移、不改 collab-server、不新增依赖。
4. 本地验证（仓库根）：`corepack pnpm -C apps/web exec tsc --noEmit`、`corepack pnpm -C apps/web lint`、`corepack pnpm -C apps/web exec vitest run`（基线 1920 passed / 2 skipped）。记录退出码。**不要在本地跑 e2e**。
5. 提交 `test(e2e): verify caret lands inside synced block before typing`（只 add `apps/web/e2e/synced-block.spec.ts`，docs/handoff/* 保持未跟踪），push（osxkeychain 挂起就 `git -c 'credential.helper=!gh auth git-credential' push origin fix/synced-block-unauthorized-stable`）。用 `gh pr edit 378 --body-file ...` 更新 PR 正文：真正根因（点击死区，附 attempt 3 证据）、测试侧修法、ec92d33 作为附带的真实竞态加固保留、为什么没放宽断言。
6. CI 验证：等新 run 五项（verify / db-test / sw-e2e / e2e-test / collab-e2e）全绿；collab-e2e 首跑通过后**再单独重跑 collab-e2e job 2 次**（`gh run rerun <run-id> --job <collab-e2e job id>`，每次等结束），3 次都通过才算修好，每次耗时和结果写进 PROGRESS.md。然后 `gh pr merge 378 --squash --delete-branch`，`git checkout master && git pull origin master`，确认 master 含合并提交。
   - 目标用例或同 spec 其它用例任一次失败：不要硬凑，下载 artifact 取证，写 PROGRESS.md + HANDOFF.md 后退出，交规划方。
   - 与改动无关的失败（Docker Hub 限流等）可重跑该 job 一次，写明依据。
7. 遇到额度、限流、配额报错或额度剩约 3%：立刻停，写本目录 HANDOFF.md（当前状态、已做、下一步）和 PROMPT.md（下一个执行者可直接粘贴的提示）后退出。

## 禁止
不 force push、不直推 master、不改全局 git 配置、不 add docs/handoff/*、不扩大范围。

## 结束汇报（中文）
改了什么、本地验证结果、三次 collab-e2e 结果、PR #378 是否合并及合并提交、剩余事项。
