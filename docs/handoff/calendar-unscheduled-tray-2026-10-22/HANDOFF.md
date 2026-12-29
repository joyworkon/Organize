# HANDOFF：calendar-unscheduled-tray（已完成并合并）

- 关闭时间：2026-10-22（北京时间）
- 分支：`feat/calendar-unscheduled-tray` 已删除（本地+远程）
- 结果：PR #517 已 squash 合并，master 提交 `6a43561`
  （`feat(calendar): 未排期任务托盘 + 拖入排期 + 拖动改期可撤销 (#517)`）
- CI 五项全绿：verify 3m17s / db-test 1m30s / e2e-test 14m8s / sw-e2e 4m44s / collab-e2e 9m46s

## 接力历史

1. ZCode GLM-5.3（PID 96908）：完成实现主体后被 Turn cancelled，无提交；成果留在工作区。
2. ZCode 重启失败（bigmodel project_token_request_failed），未动工作区。
3. Kimi K3Max（kimi-code/k3）续做：验收扫面（无实现缺口，仅修 tray 组件测试一处
   `onDragEnd` 断言参数）、补 2 条 e2e、本地验证全绿、提交 `f0d879b`、开 PR #517、
   CI 五绿后 squash 合并、删分支、切回 master 已是最新。

## 最终交付（均在 6a43561）

- `apps/web/lib/tasks/calendar-unscheduled.ts` + 单测：筛选/排序/搜索、落点补丁、
  月格与时间格落点命中、`scheduleChangeLabel` 文案、撤销快照、开关持久化
- `apps/web/lib/tasks/undo-toast.ts`：`undoToastAction()` 收敛 4 处撤销按钮
- `apps/web/components/tasks/calendar-unscheduled-tray.tsx` + 组件测：桌面板 + 手机 sheet
- `apps/web/components/tasks/task-month-view.tsx`：toolbarAction 插槽 + 月格/日周外部拖入落点与预览
- `apps/web/app/(main)/tasks/calendar/page.tsx`：托盘开关/持久化、trayDrag 编排、Esc 取消、
  拖入排期与改期/调时长/互转撤销 toast
- `apps/web/lib/tasks/use-task-mutations.ts`：删除撤销改用 helper
- `apps/web/e2e/calendar-unscheduled-tray.spec.ts`：拖入月格（撤销+Esc）、拖入时间格+撤销

## 验证记录

- `tsc --noEmit` ✔；`next lint --max-warnings 0` 零警告 ✔；`vitest run` 431 文件 3659 用例 ✔
- 日历 e2e 29 条全过；a11y/ui-adoption/smoke/dashboard-workflows 28 条全过
- CI：verify / db-test / e2e-test / sw-e2e / collab-e2e 全绿

## 遗留

- 无功能遗留。经验：mockDb 纯内存，e2e 造数后只能 SPA 导航（`page.goto` 会丢数据）；
  时间格 `data-time-grid-day` 日期键月份 0 起（如 `2026-9-22`）。
- 下一个新任务按原计划切回 Codex。
