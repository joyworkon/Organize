# PROGRESS — notes-suggestions-move-block-api-honesty

## 2026-10-19
- [x] 从最新 master（Already up to date）建分支 `fix/notes-suggestions-move-block-api-honesty`。
- [x] 核实现状：suggestions route 回显 `error.message`（GET/POST 500、PATCH 409）、authorize 任意错误伪装 404、非法 JSON 变 500、POST 无类型校验；move-block `String()` 强转、RPC 错误一律 409 回显。
- [x] 核实 RPC `move_note_block`（051 最新定义）主动 raise：`'Source and target notes must be different'` / `'Note not found or access denied'` / `'Block not found'`。
- [x] 核实客户端：`SuggestionDialog` 按数组顺序渲染（无重排），`MoveDialog` 只依赖 `response.ok` + `data.error` → 客户端无需改动；shim `listSuggestions` 由正序改为倒序对齐真实路由。
- [x] 新增 `lib/notes/suggestions-api.ts`：POST/PATCH body 解析（parseJsonBody + 类型校验：blockId 非空字符串、originalBlock/proposedBlock 为对象、suggestionId 非空字符串、status 枚举）、`suggestionNoteRejection`（PGRST116→404）、`suggestionPatchRejection`（PGRST116→409「建议不存在或已处理」，其它→null）。
- [x] 新增 `lib/notes/move-block-api.ts`：body 解析（非字符串/空串/目标即源→400「移动目标无效」，去掉 String() 强转）、`moveBlockRpcRejection`（三条 RPC raise message → 404「笔记不存在或无权限」/ 404「块不存在」/ 400「移动目标无效」，其它→null）。
- [x] 重写两个 route：统一 `serverError`（不再回显 error.message）、authorize 区分 PGRST116 与真实故障。
- [x] 对齐 mock shim：四个 handler 补非对象/类型校验，moveBlock 不存在→404「笔记不存在或无权限」、块不存在→404「块不存在」，listSuggestions 倒序。
- [x] 新增 `suggestions-api.test.ts` / `move-block-api.test.ts`；api-shim.test.ts 更新期望并补对齐用例。目标测试 51 过；tsc / lint 过。

## 最终结果（2026-10-19，已完成）
- 全量 vitest：**2429 passed / 2 skipped**（基线 2411 → +18）。
- PR：**#453**，CI 五项全绿（verify 2m35s / db-test 1m50s / e2e-test 9m3s / sw-e2e 4m8s / collab-e2e 11m30s）。
- squash 合并提交：**9bc41c8** `fix(notes): suggestions / move-block API 诚实性 (#453)`；远端特性分支已删除（gh --delete-branch），本地已切回 master 且同步（Already up to date），本地特性分支已由合并流程删除。
- 合并后未再开文档 PR；本条仅写本地 PROGRESS.md。
