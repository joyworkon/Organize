# 进度（仅本地，不提交）

## 1. 阅读与基线
- 已读取 TASK.md、DESIGN.md、页面规格/迁移计划/ui-change-guide、TimeGridView、CalendarAddDialog、共享 Button/Input/Select 与相关测试。
- 已 stash 保护其它 handoff 的已跟踪改动，更新 master 后创建 feat/calendar-time-grid-drag-create，再 pop 恢复；基线 4349ccd（#464）。
- 可用工具无五小时/周额度接口，剩余额度未知。
- 现有 SNAP_MIN=30；新增创建独立使用 15 分钟，不更改已有任务改期语义。
- 现有 TimeGridView 没有 resize 手柄/逻辑（与 TASK 现状描述不同），不新增范围外的 resize。
- 计划：纯函数+边界测试；列 pointer capture、同列幽灵、取消与 click 抑制；start/end 回调和表单校验、共享 Button/Select；完整本地验证、业务提交、PR、等待五项 CI、合并同步。
- 需要覆盖 15 分钟任务的真实高度和 24:00 右开边界，避免新建后被误归全天条。次日结束在表单中显式标注，HTML time 输入用 00:00 表示午夜。

## 2. 范围纯函数
- 新增 timeGridRangeFromOffsets：独立 15 分钟吸附、正反向、最短 15 分钟、0–1440 夹紧。
- 定向 Vitest：task-month-view.test.ts 61/61 通过（含新增 11 个范围案例）。

## 3. 空白 pointer 选区
- 已接入 capture、同列范围幽灵/时间标签、Esc/pointercancel/lostpointercapture 取消、拖选 click 抑制、轻点原槽位 +60 分钟。
- 任务按钮/子元素独立排除，保持原改期事件。
- 修正短时段布局下限为 15 分钟，午夜右开边界保留在定时区；待组件验证。

## 4–5. 表单与共享组件
- start/end 可选回调已接入；普通日期默认 09:00–10:00，网格零点正确保留，轻点默认 +60 分钟。
- 开始/结束使用共享 Input；空值、结束不晚于开始时行内报错并禁用添加，save 内同样拦截。午夜/晚间默认结束跨日显式标注「次日」，按实际日期验证。
- 非全天保存 schedule_start_at/schedule_end_at，due_date 仍等于开始；全天保留结束 null；倒数日合同不变。
- tab 使用共享 Button + aria-pressed，重复使用共享 Radix Select。
- 定向验证：日历原逻辑/月 pointer/新增时间网格 pointer 共 80/80；真实页面 Dialog（仅 mock 数据/路由/网格触发入口）9/9，涵盖 payload、15 分钟/午夜高度、默认、校验、全天/倒数日。
- tsc 初检通过。开始要求的完整 tsc/lint/vitest（不运行本地 e2e）。

## 6. 完整本地验证与提交准备
- corepack pnpm -C apps/web exec tsc --noEmit：exit 0。
- corepack pnpm -C apps/web lint：exit 0，零 ESLint warnings/errors（Next 自带 lint 命令废弃提示）。
- corepack pnpm -C apps/web exec vitest run：exit 0，324 files passed / 1 skipped；2602 tests passed / 2 skipped（11.17s）。
- git diff --check -- apps/web 通过；全仓 diff 检查发现其它任务 sidebar-note-tree handoff PROGRESS 的既有 EOF 空行，未改动。
- 新增纯函数 11、pointer 11、Dialog 9 共 31 个测试；测试包含午夜右开终点和实际创建 payload。
- 未运行本地 e2e/浏览器截图/真机浅暗验收；CI 原有 calendar UI 及其它 e2e 负责集成回归。
- 额度接口仍不可用；五小时/周剩余额度未知。
- 将仅提交 5 个业务/测试文件；其它 handoff 及本目录 PROGRESS/TASK/PROMPT 均不提交。

## PR 与 CI
- 已提交并 push：716bf56da257d58e70225a36c44e23e5b7447b21（feat(calendar): drag to create time range in day/week grid）。
- PR：https://github.com/joyworkon/Organize/pull/465。
- 业务工作区干净；其它 handoff 本地改动保持未暂存。
- 开始等待五项 CI 全绿；此后不推仅文档/PROGRESS 的提交。

## 完成：CI、合并与同步
- CI run 39341761268，PR HEAD 716bf56 经最终机器核对五项均 COMPLETED/SUCCESS：verify 3m39s、db-test 1m41s、e2e-test 8m31s、sw-e2e 4m4s、collab-e2e 9m57s。
- gh pr checks 465 --watch 持续等待至 exit 0 后才合并；未依赖通知离开。
- gh pr merge 465 --squash --delete-branch --match-head-commit 716bf56da257d58e70225a36c44e23e5b7447b21 成功。
- PR #465 已于 2026-10-19T23:38:39Z 合并；merge commit 3461f118ef987a5085ee6fa5603c4aa8c2e7c22b。
- 已回 master，再次 git pull --ff-only origin master；本地/远程特性分支均删除；apps/web 工作区和暂存区干净。
- 其它任务的本地 handoff 改动和未跟踪文件保留；本 PROGRESS 始终未提交。最终切分支未被文件阻挡，无需额外 stash。
- 无代码/CI 阻塞。基线无底边 resize，本次未新增；未作本地浏览器/真机视觉验收，未运行本地 e2e。
- 额度查询工具仍不可用，五小时/周额度未知；任务已完成，无需未完成交接。
