# PROGRESS notes-comments-api-honesty

## 2026-10-19 实现完成（待验证）

- 分支 `fix/notes-comments-api-honesty`（基于最新 master，pull 时 Already up to date）。
- 核实结论：TASK.md 六项问题全部属实；客户端 `editor-dialogs.tsx` 的 mutate 对非 ok 响应只显示 `data.error` 再 reload，不依赖幂等成功 → DELETE/PATCH 404 安全，客户端无需改动。
- 新增 `apps/web/lib/notes/comments-api.ts` 纯函数：parse POST/PATCH/DELETE 请求体（非法 JSON/非对象 → 400 请求格式错误；blockId/body 非字符串 → 400 评论内容无效；threadId 提供但非字符串 / PATCH 字段类型错 → 400 请求格式错误；PATCH/DELETE 无目标 → 400 无效操作）；PGRST116 分类（noteContext/threadLookup/commentPatch/threadPatch → 404）；DELETE 0 行分类（commentDelete/threadDelete → 404）。
- 新增 `apps/web/lib/notes/comments-api.test.ts`（vitest，覆盖 TASK 第 2–6 项各分支）。
- 重写 `app/api/notes/[id]/comments/route.ts`：所有 Supabase 错误走 `serverError`（不泄露 message）；getContext 区分 PGRST116（404）与其它（500）；PATCH 0 行 → 404；DELETE 改 `.delete().select("id")` 按删行数判 0 行 → 404；正常路径语义不变（GET 嵌套正序、POST 201、建线程失败回滚线程）。
- 对齐 `lib/mock/api-shim.ts`：dispatch 非法 JSON → 400 请求格式错误（不再 500 回显 message）；comments 三 handler 非对象 body → 400、字段类型校验、PATCH 目标不存在 500→404、DELETE 0 行 → 404。
- DELETE 0 行按 TASK 首选方案处理为 404：经核对客户端（editor-dialogs mutate）不依赖幂等成功，失败会展示错误文案，故无需保留假成功。

## 2026-10-19 验证与 PR

- 本地验证全绿：`tsc --noEmit` ✓；`next lint` ✓（0 warning）；`vitest run` 312 文件 **2411 passed / 2 skipped**（基线 2385 + 新增 26）。
- 提交只含 4 个业务文件 + 本目录 TASK/PROMPT/PROGRESS（其它 handoff 目录保持未暂存）。
- 已开 PR #452：https://github.com/joyworkon/Organize/pull/452 ，等 CI 五项（verify/db-test/e2e-test/sw-e2e/collab-e2e）。

## 2026-10-19 合并完成（最终状态，仅本地）

- CI 五项全绿：verify 7m58s / db-test 3m59s / e2e-test 8m19s / sw-e2e 4m21s / collab-e2e 14m49s。
- `gh pr merge 452 --squash --delete-branch`：远端已合并，squash 提交 **d1fb4ab1eaa8f1d315466fbaae4998d8f68548ee**；本地 checkout 被脏 PROGRESS 卡住 → 按预案 stash（仅已跟踪）→ 切 master → 恢复，未在特性分支产生本地 merge。
- gh 的 --delete-branch 因本地中断未删远端分支，已补 `git push origin --delete fix/notes-comments-api-honesty`，`ls-remote` 确认远端分支不存在；本地分支已 `branch -D`；本地 master 已 pull 到 d1fb4ab。
- 未 force push、未直推 master；合并后不开只改 PROGRESS.md 的文档 PR，本段为最终状态，仅写本地。
- 任务完成定义全部满足：tsc / lint / vitest（2411 passed / 2 skipped）本地绿，CI 五项绿，PR #452 已 squash 合并。
