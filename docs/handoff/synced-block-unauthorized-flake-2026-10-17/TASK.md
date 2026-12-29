# 任务：查清并修掉 collab-e2e「无权视角」同步块用例的时序 flake（规划：五狗；执行：Codex）

> **模型：`gpt-6-astra`**。理由：失败点在双浏览器协作 + RLS 无权（PATCH 404）+ 防抖 flush 的异步时序上，可能是测试等待不足，也可能是产品里 404 失败态偶发没显示（那就是「假装成功」类真实 bug），需要跨 e2e / 同步块扩展 / 协作会话做根因判断，属于「复杂异步竞态、权限/RLS、协作边界」，按规则用 astra。

仓库 /Users/k/Documents/ZCode/Organize，基线 master `0df759d`（#377 已合并）。只做下面这一件事，不要扩大范围。

## 背景（已登记的反复遗留）
`apps/web/e2e/synced-block.spec.ts` 第 340 行左右的用例「无权视角（撤权等价态）：B 可读笔记但拿不到同步块，编辑不落库不假成功」在 collab-e2e job 里已至少两次首跑失败、单 job 重跑后通过：
- PR #368（见 `docs/handoff/task-inline-detail-load-honesty-2026-10-17/PROGRESS.md` 第 92–101 行）；
- PR #377，CI run 39038093765，原 job 117411881644（失败日志见 `docs/handoff/task-queue-writer-recurring-next-honesty-2026-10-17/collab-e2e-failed.log`）。
两次失败都在第 357 行 `await expect(toolbarStatus(pageB, "同步失败")).toBeVisible({ timeout: 15_000 })`：15s 内工具栏里没出现「同步失败」（element(s) not found）。
每次都要人工判断 + 重跑，浪费约 12 分钟 CI，且有可能掩盖真实的「无权编辑静默丢失 / 假成功」问题。

相关代码（先读）：
- `apps/web/e2e/synced-block.spec.ts`：`openNote`（第 56 行，等 `.note-page[data-collab-session="ready"]`）、`typeInBlock`（第 76 行）、`toolbarStatus`（第 128 行）、目标用例（约 340–365 行）。
- `apps/web/components/editor/extensions/synced-block.tsx`：同步块工具栏状态机（已同步 / 同步中 / 同步失败 / 重试…）与 PATCH `/api/synced-blocks/*` 防抖 flush。
- `/api/synced-blocks/[id]` 路由（自己 git grep 找）：RLS 拿不到行时返回什么状态码/响应体。
- `.github/workflows/ci.yml` 第 326 行左右 collab-e2e 的 upload-artifact（失败时的 playwright 报告/error-context）。

## 目标
找到真正根因，做最小修复，让这个用例稳定通过，**且断言含义不放宽**：B 编辑后必须如实显示「同步失败」（不能改成接受「已同步」或任意状态），A 的服务端内容必须不含 B 的改动。

## 执行步骤（按顺序，一步做完再做下一步）
1. `git checkout master && git pull origin master`（若 osxkeychain 挂起，用 `git -c 'credential.helper=!gh auth git-credential' pull origin master`），确认 HEAD 为 `0df759d` 或更新；建分支 `fix/synced-block-unauthorized-stable`。
2. 取证：用 `gh run view 39038093765 --log-failed`、`gh run download 39038093765`（若有 collab-e2e 的报告 artifact）看失败时 pageB 工具栏实际显示什么状态、B 的 PATCH 请求有没有发出、返回码是什么；能找到 #368 那次失败 run 的话也一起看（`gh pr checks 368` / `gh run list`）。把证据要点写进本目录 `PROGRESS.md`。拿不到 artifact 就如实写明。
3. 读上面列的代码，写出根因判断（PROGRESS.md），至少回答：
   - B 打开 note1 后，同步块在 B 侧的初始加载（GET）在无权时会进入什么状态？`typeInBlock` 是否可能在该状态确定之前就输入，导致输入没有触发 flush，或被后续服务端内容刷新覆盖？
   - PATCH 404 之后，状态机是否一定会落到「同步失败」？有没有分支会落到别的文字（如离线/无权/重试中）或保持「同步中」/静默？
   - 下面只是**猜测，必须核实**：可能是 B 侧块初始化（无权 GET 失败）与 typeInBlock 竞态，输入落在块被重新渲染之前而丢失，从未发起 PATCH。
4. 按根因最小修复：
   - 若是**测试等待不足**：只改这个用例（必要时改它用到的辅助函数，但不能影响其它用例的语义），在输入前等一个可观测的就绪信号（例如 B 侧块状态已定形、编辑器内容稳定），或确认输入真的进了块（内容可见）再等「同步失败」。可参考仓库已有的 `expect.poll` / `toPass` 用法。
   - 若是**产品 bug**（例如 404 后状态没落到「同步失败」、无权时输入被静默丢弃却不提示）：在 `synced-block.tsx`（或其直接依赖）做最小修复，让失败如实显示，并补 vitest 单测覆盖该分支。
   - **勿做**：不放宽断言、不删用例、不加 `test.skip`/`test.fixme`/`test.retry`/`test.slow`、不加固定 `waitForTimeout`、不改其它 spec、不改 playwright 配置和 CI workflow、不改 DB schema/RLS/RPC SQL/迁移、不改 collab-server、不改 `globals.css`、不新增依赖。
5. 本地验证并记录退出码（仓库根目录跑）：`corepack pnpm -C apps/web exec tsc --noEmit`、`corepack pnpm -C apps/web lint`、`corepack pnpm -C apps/web exec vitest run`（基线 1917 passed / 2 skipped）。**不要在本地跑 e2e**（会占用 3000/3200 端口上的服务），e2e 交给 CI。
6. 提交（`test(e2e): ...` 或 `fix(editor): ...`，按实际改动），只 add 本次代码/测试文件（`docs/handoff/*` 保持未跟踪）；push 分支（osxkeychain 挂起就用 `git -c 'credential.helper=!gh auth git-credential' push -u origin <分支>`，不改全局配置），`gh pr create`，正文写清：两次失败证据、根因、改法、为什么没放宽断言。
7. CI 验证：等五项（verify / db-test / sw-e2e / e2e-test / collab-e2e）全绿。为确认 flake 真的消失，collab-e2e 首跑通过后**再额外重跑 collab-e2e 这一个 job 2 次**（`gh run rerun <run-id> --job <collab-e2e job id>`，每次等结束），3 次都通过才算修好，把每次耗时和结果写进 PROGRESS.md。然后 `gh pr merge --squash --delete-branch`，切回 master 同步。
   - 若目标用例在任一次里仍失败：不要再加等待硬凑，停下来把失败证据和新判断写进 PROGRESS.md 和 HANDOFF.md，退出，交给规划方。
   - 与改动无关的失败（Docker Hub 限流等）可只重跑该 job 一次，在 PROGRESS.md 写明依据。

## 禁止
不 force push、不直推 master、不改 3000/3200 端口上的服务、不动 .env、不写密钥、不改 DB schema/RLS、不改任何 RPC SQL、不做画布、不做跨 tab 并发新建。

## 额度与交接（必须遵守）
官方没有「额度降到 3%」的事件钩子，你要自己保证：
- 每完成上面一个步骤，就把进度追加写到本目录 `PROGRESS.md`（做了什么、当前分支/提交、下一步）。
- 若你能查到自己的额度，剩余 ≤5% 时开始准备交接，≤3% 时立即停新工作。
- 一旦遇到额度/限流/配额类报错（usage limit / rate limit / quota），立刻停止编码，写本目录 `HANDOFF.md`（目标、分支、HEAD、已完成、未完成、验证结果、下一步）和可直接粘贴的 `PROMPT.md`，然后退出。

## 结束汇报（中文）
用的模型、根因结论、做了什么、分支/提交/PR 链接、各验证命令结果、CI 三次 collab-e2e 结果、是否合并、剩余事项。
