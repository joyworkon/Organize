# PROGRESS：library reading_item resource_role 加载诚实性

- [2026-10-19] 同步 master（HEAD f526992，与基线一致），建分支 `fix/library-reading-role-load-honesty`。
- [2026-10-19] 背景 1 核实**属实**：`app/(main)/library/[id]/page.tsx:328-332` 非属主分支 `const { data: role } = await supabase.rpc("resource_role", ...)` 只取 data、忽略 error、无 try/catch——RPC 失败静默兜底 viewer 并传给 ResourceShareDialog 伪装「仅查看」，抛错则是未处理 promise rejection。需要修。
- [2026-10-19] 新增 `apps/web/lib/share/resource-role-load.ts`（`RESOURCE_ROLE_LOAD_ERROR_MESSAGE` + `resolveResourceRole`）与 `resource-role-load.test.ts`（9 个用例：owner/editor/viewer 成功原样、error 真值、data null、data undefined、非法字符串、error 为异常对象、文案常量）。定向 vitest：9 passed。
- [2026-10-19] 页面接线完成：新增 `readingRoleUnverified` / `roleLoadAttempt` state，角色 effect 读 error + try/catch 经 `resolveResourceRole` 收敛并依赖 `roleLoadAttempt`；新增 `retryLoadReadingRole`（递增计数）；`ResourceShareDialog` 传 `roleUnverified` / `onRetryRole`，`myRole={readingRole ?? "owner"}` 保持不变。移除不再使用的 `isCollabRole` 导入。
- [2026-10-19] `resource-share-dialog.tsx` 新增可选 props `roleUnverified` / `onRetryRole`；为真时在 DialogDescription 下方渲染 `role="alert"` 提示行（RESOURCE_ROLE_LOAD_ERROR_MESSAGE + 「重试」按钮），为假/未传渲染不变。其它调用点（notes/[id]）不传新 prop，不受影响。
- [2026-10-19] 本地验证：tsc --noEmit 退出码 0；next lint 无警告无错误（退出码 0）；vitest run 全量 2232 passed / 2 skipped（基线 2223 + 新增 9，全部通过；退出码 0）。
- [2026-10-19] 提交 f90140c 并推送；开 PR #434（提交仅含 4 个业务文件 + 本目录 PROGRESS.md，其它 docs/handoff 保持未暂存）。
- [2026-10-19] CI 五项全绿：verify 3m5s / db-test 2m31s / e2e-test 8m46s / sw-e2e 4m13s / collab-e2e 10m50s。
- [2026-10-19] `gh pr merge --squash --delete-branch`：远端已合并（squash 提交 8e969d5）；本地切分支被未提交的本文件卡住，按预案 stash → checkout master → pull（ff 至 8e969d5）→ 删本地分支 → stash pop。gh 合并中断未删远端分支，已手动 `git push origin --delete fix/library-reading-role-load-honesty` 并确认 ls-remote 为空。
- [2026-10-19] **完成定义核对**：PR #434 已 squash 合并进 master ✅；本地 master 已同步 ✅；远端分支已删 ✅；reading_item resource_role 失败不再静默伪装只读协作者（对话框 role="alert" + 重试，安全兜底仍为 viewer，rpc 抛错不再是未处理 rejection）✅；新增纯函数 + 9 单测 ✅；勿做清单文件均未改 ✅；tsc / lint / vitest / CI 全绿 ✅。本文件保持未提交，不再开文档 PR。
