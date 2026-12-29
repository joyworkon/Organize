# PROGRESS — collections-digest-api-honesty

## 步骤 1 — 同步与范围复核（2026-10-19）
- 执行模型：Codex / gpt-6.1-sol（会话提供的模型身份）。
- 已 stash 原有已跟踪 handoff 改动，checkout master、pull origin master（最新 a251c32），建立 fix/collections-digest-api-honesty，再 stash pop 恢复。
- TASK.md / PROMPT.md 已读；业务范围仅 digest 路由与新增 digest-api.ts / digest-api.test.ts，客户端零改动。
- 无可用五小时/周额度查询工具，额度未知。

## 步骤 2 — 调用方与错误合同复核
- digest-preview-dialog.tsx 只依赖 res.ok 与响应 error，无需改客户端。
- 确认来源 4 处查询、幂等查询忽略 error，落库泄露 message，非对象 body 未校验。
- assertDigestBudget 的空来源抛普通 Error，超数量/长度抛 DigestBudgetError；未知预算异常改走 serverError。
- 文件关联正文查询错误必须中止；无行保留原有文件名占位。AI 502 脱敏与溯源不阻断保持。
- 追加日志首次使用 Python 失败（stdin 编码），已改用 apply_patch，业务无影响。

## 步骤 3 — 实现
- 新增纯函数解析 body、区分查询 error/missing/ok、分类预算错误。
- 路由接入来源/关联正文/幂等/保存查询分类，未知错误统一 serverError，不回显 DB message。
- 溯源 upsert 错误仅记录日志，响应仍成功。待补测试与验证。

## 步骤 4 — 单测
- 新增 digest-api.test.ts：32 项通过（定向 vitest，1 文件，166ms）。
- 覆盖非法 body/JSON、三类来源错误与无行、文件关联正文错误/无行、幂等错误/复用、预算已知/未知异常、保存错误/无行、溯源非阻断、AI 502 脱敏。
- 进入全量验证前再次检查能力：仍无额度查询工具，五小时/周额度未知。

## 步骤 5 — 全量验证首轮
- lint 通过：No ESLint warnings or errors。
- tsc 首轮发现查询泛型成功分支仍含 null；已将成功数据类型改为 NonNullable<T>，待重跑。
- 首轮 vitest 命令退出 0；完整统计将从报告读取。
- 全仓 git diff --check 发现原有其它 handoff PROGRESS.md 末尾空行；未改动它，本任务 route 的 diff --check 通过。

## 步骤 5 补充 — 类型修复
- 成功分支 NonNullable<T> 修正后，Supabase 的泛型仍将 T 推断成 null；改为捕获完整查询结果 T，再取 T["data"]，保留原查询数据类型。
- 修复后 tsc --noEmit 已退出 0。
- 已取得全量 JSON 报告：2486 passed / 2 skipped / 0 failed，success=true。
- 当前最终类型签名下再跑一次与 CI 相同的零警告 lint 与全量 vitest；未运行本地 e2e。

## 步骤 6 — 本地验证完成与提交准备
- 最终 tsc --noEmit 通过（exit 0）。
- 最终 next lint --dir lib --dir components --dir app --max-warnings 0 通过，零警告/错误。
- 最终全量 vitest JSON：2486 passed、2 skipped、0 failed；新增 32 项。定向测试 1 文件全过。
- 未运行本地 e2e，未操作 3000/3200 进程，无客户端/schema/RLS/依赖改动。
- 应用 pr 技能模板编写 PR；只提交 route.ts、digest-api.ts、digest-api.test.ts、本目录 TASK.md/PROMPT.md。
- PROGRESS.md 与其它 handoff 改动均留本地，不提交。

## 步骤 7 — 提交与推送
- 提交 d8fbe33：fix(collections): distinguish digest API failures from missing sources。
- 已核验暂存/提交范围正好 5 个指定文件；PROGRESS.md 未提交，其它 handoff 改动未暂存。
- 已推送 fix/collections-digest-api-honesty 到 origin，未 force push，未直接推 master。

## 步骤 8 — PR 与 CI 等待
- PR #456：https://github.com/joyworkon/Organize/pull/456。
- 后续只追加本地 PROGRESS，不推文档提交。等待 verify / db-test / e2e-test / sw-e2e / collab-e2e 全部成功后 squash merge。
- 阶段额度检查：没有可用查询工具，五小时/周额度未知；未遇到额度/限流报错。
- CI 首项完成：db-test 成功（1m24s）；其余四项仍在执行，持续 watch 中。
- CI verify 成功（2m55s），sw-e2e 成功（4m33s）；剩余 e2e-test 与 collab-e2e 正在测试阶段。
- CI e2e-test 成功（7m49s）；四项已绿，仅 collab-e2e 正在真实后端协作测试中。

## 步骤 9 — CI 全绿与合并
- CI run：https://github.com/joyworkon/Organize/actions/runs/39300133011。
- verify：success（2m55s）。
- db-test：success（1m24s）。
- e2e-test：success（7m49s）。
- sw-e2e：success（4m33s）。
- collab-e2e：success（11m3s）。
- gh pr checks 456 --watch 已完成，退出 0；五项均 pass，没有靠通知提前结束。
- 准备执行 squash merge + delete branch，仅允许合并已验证 HEAD d8fbe33c46eda7f925341e7260f3ce4648329d03。

## 步骤 10 — 最终状态（完成）
- PR #456 已在 2026-10-19T18:20:31Z squash 合并。
- 合并提交：e577090d88a0c129440b802a213ee4f302cf3c6d。
- 原业务提交：d8fbe33c46eda7f925341e7260f3ce4648329d03。
- gh pr merge --squash --delete-branch 执行成功；本地已切回 master，HEAD 为合并提交；再次 pull origin master 同步。
- 本地与远程 fix/collections-digest-api-honesty 分支已删除。
- 工作区业务文件干净、暂存区为空；原有其它 handoff 改动保留且未暂存；本 PROGRESS.md 仅在本地。
- 本地验证：tsc / 零警告 lint 全过，Vitest 2486 passed / 2 skipped；新增 32 项测试。无本地 e2e。
- PR CI 五项全绿，完成定义全部满足。无任务内遗留事项。
- 额度：五小时/周查询不可用，剩余额度未知；全程未遇到配额/限流错误。
- 临时验证产物仅在 /tmp：collections-digest-api-honesty-vitest.log、*-vitest-final.log、*-vitest.json、*-pr.md，均未提交。
