# PROGRESS — calendar-time-grid-event-resize-2026-10-19

## 代码勘察结论（master 3d55774）
- `TimeGridView`（task-month-view.tsx L192–765）：定时块 button（L667–702）只有整块 move 拖拽（startTimedDrag/moveDrag/endDrag），无 resize。
- 已有可复用：`snapMinutes`(30min)、`CREATE_SNAP_MIN=15`、`timeGridRangeFromOffsets`（15min 吸附+夹 0..1440+最短15 的写法样板）、`minutesLabel`、`edgeScroll`/`stopEdgeScroll`/`edgeScrollRef`/`lastPointerRef`（L391–431）、`layoutDayTimedEvents`（lane/lanes）、`useHotkey`（L229 仅 selection 注册 Esc）。
- 提交写法样板：endDrag L481–487（保留 all_day/timezone/recurrence_rule）。
- 预览样式样板：selection 预览 L705–718（`border-dashed border-primary/40 bg-primary/10` + `HH:MM – HH:MM` 标签，role="status"）。
- 点击抑制样板：`movedRef`（drag 后拦 click）；selection 用 `suppressCreateClickRef`。
- 测试约定：jsdom + createRoot + act，MouseEvent 模拟 pointer（pointerId/isPrimary 手挂），getBoundingClientRect mock，capture mock 逐元素 defineProperties。
- 坑：time-grid-create.pointer.test.tsx L124 用 `button.querySelector("span")` 取第一个 span → 热区 span 必须追加在时间/标题两个 span **之后**。
- task-month-view.test.ts 的 TimeGridView SSR 断言不传 onUpdateTaskSchedule → 热区/aria-keyshortcuts gate 在该回调即可零影响。
- 无 e2e 引用 time-grid 内部结构；a11y-button-names 只查 button 名（热区用 aria-hidden span，不影响）。
- tasks/calendar 链路无 alt+方向键冲突。

## 计划改动点
- [ ] 新建 `apps/web/lib/tasks/time-grid-resize.ts`：`resizeRangeFromPointer` / `nudgeRange` + 单测
- [ ] task-month-view.tsx：resize 状态(ref+state)、上下沿热区 span、moveResize/endResize/cancelResize、resize 边缘滚动、预览（含 lane 定位）、提交
- [ ] Esc：useHotkey 条件扩为 selection||drag||resize；move drag 的 capture 元素入 ref 以便释放；取消拦 click
- [ ] 幽灵卡标签改「周X HH:MM – HH:MM」（end=slotMin+时长，夹 24:00）
- [ ] 键盘 onKeyDown：⌥↑/↓ ±30 move，⌥⇧↑/↓ ±15 resize-end + aria-keyshortcuts
- [ ] 新测试 time-grid-resize.pointer.test.tsx（7 用例）

## 进度日志
- 10-19 分支 feat/calendar-time-grid-event-resize 已建（基于 3d55774，pull 已最新）
- 10-19 纯函数 time-grid-resize.ts + 9 单测过（修正 4 处测试期望值算错，实现不变）
- 10-19 组件接入完成：热区 span（追加在内容 span 后）、resize 状态机、预览（lane 定位）、resizeEdgeScroll、endResize 提交一次、Esc 三分支取消（selection/drag/resize）、dragPointerRef 释放 capture、幽灵卡「周X HH:MM – HH:MM」、⌥±30/⌥⇧±15 + aria-keyshortcuts
- 10-19 组件测试 time-grid-resize.pointer.test.tsx 9 例全过；既有 80 例不受影响
- 10-19 门禁：tsc ✓ lint ✓ vitest 329 文件 2651 过 ✓
- 10-19 提交 b6bed80（仅 4 个业务文件）→ push → PR #468 已开，等 CI 五项
- 10-19 CI 五项全绿（verify 2m17s / db-test 1m27s / e2e-test 8m57s / sw-e2e 3m24s / collab-e2e 11m52s）→ squash 合并 PR #468 → master d6dc3ab，特性分支已删，master 已同步
- 完成定义达成，无遗留
