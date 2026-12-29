# 进度：日历未排期任务托盘 + 拖入排期 + 拖动改期可撤销

- 分支：`feat/calendar-unscheduled-tray`（基于 master c7d94ca）
- 模型：ZCode GLM-5.3 起步（中断）→ Kimi K3Max（kimi-code/k3）续做收尾
- 状态：**已完成**：提交 `f0d879b` → PR #517 → CI 五项全绿 → squash 合并为 master `6a43561` → 分支已删 → 本地 master 已同步
- 中断：2026-10-22 ~11:20 北京时间，PID 96908 退出（Turn cancelled）；重启遇 bigmodel project_token_request_failed；改派 Kimi 续做完成

## 设计决策

1. **筛选口径**（`lib/tasks/calendar-unscheduled.ts`）：未删除、`status` 为 todo/in_progress、
   `schedule_start_at` 与 `due_date` 均为空、`recurrence_rule` 为空（重复任务不进托盘）。
   排序复制 DB 既有规则：is_pinned desc → sort_order asc → created_at desc → id desc。
2. **拖拽复用 pointer 基础设施**：托盘条目 setPointerCapture，指针位置经页面状态
   （`trayDrag: {task, clientX, clientY, moved}`）下发给 TaskMonthView / TimeGridView，
   视图内部用现有网格几何（monthRowsRef / gridRef）算落点并渲染同风格预览；
   落点经 `onUnscheduledDragTarget` 回传页面，pointerup 时页面取最后一次上报。
   Esc → 页面清 trayDrag，托盘条目观察到 drag 会话消失即标记 cancelled 并吞 click。
   指针不在对应视图容器矩形内 → 落点 null → 松手取消（落在日历外取消）。
3. **落点补丁**：全天 = start 当日 00:00 / end null / all_day true（与快速新建全天同形状）；
   定时 = start 吸附 30 分钟槽位、时长 60 分钟（复用 `ALLDAY_TO_TIMED_DEFAULT_MIN`）。
4. **撤销一致**：新增 `lib/tasks/undo-toast.ts` 的 `undoToastAction()` helper 收敛 4 处重复
   createElement（toggle 完成 / 快捷改期 / 删除 / 新增各处）；`rescheduleTask`（月格+手机拖动）
   与 `updateTaskSchedule`（时间格移动/resize/互转/popover 改期）成功后也弹撤销 toast，
   标题由纯函数 `scheduleChangeLabel(before, after)` 区分（改期/调时长/转全天/转定时/移除）。
5. **开关持久化**：独立 key `organize:calendar-unscheduled-tray:{userId}`，存 JSON boolean，
   默认关闭；读写函数与 calendar-view-options 同风格（纯函数 + try/catch）。
6. **布局**：托盘为日历右侧兄弟面板（`hidden md:flex`，w-72，border-l），开关按钮经
   TaskMonthView 头部 `toolbarAction` 插槽渲染（aria-label="未排期任务" + 数量徽标）；
   手机（<768）同一按钮打开底部 Dialog（复用 quick-create 的底部 sheet 样式），行内只有
   「今天 / 明天」按钮，无拖拽。
7. **既有选择器**：不改既有 data 属性；预览沿用现有样式类。外部拖拽的月格高亮复用
   `dragOverDate` 同款 ring 样式，ghost 用现有 monthDrag ghost 同款虚线条。
8. **e2e 造数**：mockDb 纯内存、整页刷新即丢，e2e 从仪表盘「快速记录」建无日期待办后
   全程 SPA 导航（全部待办 → 日历 tab）进日历；时间格日期键月份 0 起（`2026-9-22`）。

## 步骤

- [x] 读 TASK / AGENTS / DESIGN / ui-change-guide / page-specs + 相关源码
- [x] 建分支
- [x] lib/tasks/calendar-unscheduled.ts + 单测
- [x] lib/tasks/undo-toast.ts + 替换三处重复
- [x] calendar-unscheduled-tray.tsx（桌面面板 + 手机 sheet + 行组件）
- [x] task-month-view.tsx：toolbarAction 插槽 + 外部拖拽落点/预览
- [x] calendar/page.tsx：状态编排 + 撤销 toast + 开关持久化
- [x] 组件测试（tray + 纯函数）
- [x] e2e 两条（拖入月格+Esc+撤销；拖入周视图 14:00 时间格+撤销恢复）
- [x] tsc / lint 零警告 / vitest 全量 / 日历 e2e 回归
- [x] 提交 f0d879b + PR #517
- [x] CI 五绿 + squash 合并（master `6a43561`，分支已删）

## 验证记录（Kimi K3Max 续做，2026-10-22）

- 修复上轮遗留：tray 组件测试 `onDragEnd` 断言漏了抬起点坐标参数（组件实签 `(task, x, y)`）
- `npx tsc --noEmit` ✔
- `npx next lint --dir lib --dir components --dir app --max-warnings 0` ✔ 零警告
- `npx vitest run`：431 文件 / 3659 用例全过（1 skipped 文件、2 skipped 用例为既有跳过）
- 新 e2e `calendar-unscheduled-tray.spec.ts` 2 条过
- 日历 e2e 回归 29 条全过（allday-drag-create / allday-span / complete-toggle /
  quick-create(+multiday) / task-menu / timed-overlap / unscheduled-tray）
- 加跑 a11y-button-names / ui-adoption / smoke / dashboard-workflows 28 条全过
