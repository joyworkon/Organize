# calendar-time-grid-event-resize-2026-10-19 — 日/周时间网格：拖边缘改时长 + 拖动可 Esc 取消 + 时间范围标签 + 键盘改时间

## 用户能感受到的目标
在日历的日视图/周视图里，鼠标移到一个定时任务块的上沿或下沿会出现上下调整光标，按住拖动就能直接改开始/结束时间（像 Google 日历那样），拖动过程中实时显示「09:00 – 10:30」；拖动或调整中按 Esc 立即取消回原位；拖动整块改期时幽灵卡也显示完整的时间范围而不只是开始时间。选中（聚焦）任务块后还能用键盘 ⌥↑/⌥↓ 前后挪 30 分钟、⌥⇧↑/⌥⇧↓ 缩短/延长 15 分钟。

## 现状问题（已查代码，master 3d55774）
文件 `apps/web/components/tasks/task-month-view.tsx` 的 `TimeGridView`（约 L192–766）：
- 定时任务块（L665 附近 `dayEvents[di].map` 渲染的 `<button>`）只有整块拖动改期（`startTimedDrag`/`moveDrag`/`endDrag`，保持时长），**没有任何改时长能力**，想把 1 小时会议改成 1.5 小时只能打开详情弹窗手改。
- 拖动整块时（`drag` 状态）**没有 Esc 取消**：`useHotkey` 只在 `selection`（空白拖选新建）时注册了 Escape（L229）。
- 幽灵卡（约 L730–755）只显示「周X 09:00」，不显示结束时间，用户不知道落下后到几点。
- 定时块 button 对键盘无改期/改时长操作。
- 已有工具：`snapMinutes`（30 分钟，任务改期）、`CREATE_SNAP_MIN = 15`（空白拖选）、`minutesLabel`、`edgeScroll`（边缘自动滚动）、`layoutDayTimedEvents`（并列 lanes）、`onUpdateTaskSchedule(taskId, TaskSchedule)`（提交 schedule_start_at / schedule_end_at / all_day / timezone / recurrence_rule）。

## 目标行为
1. **纯函数**（导出，便于单测，放在 task-month-view.tsx 顶部 helper 区或新建 `apps/web/lib/tasks/time-grid-resize.ts` + 测试）：
   - `resizeRangeFromPointer({ edge: "start"|"end", startMin, endMin, pointerMin })` → 新的 `{ startMin, endMin }`：按 15 分钟吸附；最短 15 分钟；start 不小于 0，end 不大于 1440；拖过对边时夹住而非翻转。
   - `nudgeRange({ startMin, endMin, deltaMin, mode: "move"|"resize-end" })`：move 保持时长并夹在 0..1440；resize-end 只改结束、最短 15 分钟。
2. **调整手柄**：每个定时块（仅当 `onUpdateTaskSchedule` 存在、块高度 ≥ 约 20px 时）在上沿与下沿各渲染一个透明热区（高约 6px，`cursor: ns-resize`，`touch-action: none`，`aria-hidden`），pointerdown 在热区时进入 resize 模式而不是 move 模式（stopPropagation，避免同时触发整块拖动与 onClick）。不得改变块本身的选择器/结构让现有测试失效（热区作为 button 内的子元素或兄弟绝对定位元素均可，自选；注意 button 内不能嵌套交互元素——热区用 span/div 即可）。
3. **resize 过程**：pointer capture + 复用 `edgeScroll` 的思路实现边缘滚动；实时用虚线/半透明预览显示新范围（复用空白拖选的预览样式：`border-dashed border-primary/40 bg-primary/10` + 「HH:MM – HH:MM」标签），原块变淡（同 move 的 `opacity-30`）。pointerup 时若范围有变化，调用一次 `onUpdateTaskSchedule`（保留 all_day、timezone、recurrence_rule，与 endDrag 写法一致）；未变化则视为无操作，且不触发 onTaskClick 以外的副作用（resize 后不应打开详情）。
4. **Esc 取消**：move 拖动或 resize 进行中按 Esc → 释放 capture、停止边缘滚动、清状态、不提交；之后的 click 不打开详情。可扩展现有 `useHotkey` 注册条件为 `selection || drag || resize`。
5. **幽灵卡时间范围**：move 拖动的幽灵卡标签改为「周X 09:00 – 10:30」（结束 = slotMin + 原时长，跨午夜时显示「次日 HH:MM」或夹到 24:00，自选但要一致）。
6. **键盘**：定时块 button 聚焦时 ⌥↑/⌥↓ 调用 nudge move ±30 分钟，⌥⇧↑/⌥⇧↓ resize-end ±15 分钟，preventDefault；每次按键提交一次 `onUpdateTaskSchedule`。按钮补 `aria-keyshortcuts` 或在 title/aria-description 中说明（不要改现有 aria-label 若测试依赖它）。
7. 日视图（1 列）与周视图（7 列）都生效；全天条/跨天条不加 resize（保持现状）。

## 改哪些文件
- `apps/web/components/tasks/task-month-view.tsx`（TimeGridView）
- 可选新建 `apps/web/lib/tasks/time-grid-resize.ts` + `.test.ts`
- 新增组件测试 `apps/web/components/tasks/time-grid-resize.pointer.test.tsx`（参照现有 `time-grid-create.pointer.test.tsx` 的 pointer 模拟写法）：下沿拖动延长、上沿拖动提前、最短 15 分钟、Esc 取消不提交、resize 后不打开详情、move 拖动 Esc 取消、键盘 ⌥⇧↓ 延长 15 分钟。
- 如需样式只用现有 token/Tailwind 类，不写死颜色；深浅色都要可见。

## 约束
- 不改 `onUpdateTaskSchedule` 签名、TaskSchedule 类型、`/tasks/calendar/page.tsx` 的保存/乐观更新链路；不改月视图拖拽（#462）与空白拖选新建（#465）的行为与测试。
- 现有 30 分钟整块改期吸附保持不变；resize 用 15 分钟吸附。
- 不引入新 UI 库；不在网格祖先加 transform/contain。
- 一次 resize 或一次按键只提交一次。
- 现有 e2e 选择器不改；若必须调整，同步改测试并在 PR 里说明。

## 验收标准
- 周/日视图里把鼠标放到任务块下沿出现 ns-resize 光标，往下拖 30 分钟后松手，任务结束时间延长 30 分钟，开始不变；上沿同理改开始时间。
- 拖动中实时显示「HH:MM – HH:MM」；拖到比 15 分钟更短会被夹住。
- move 或 resize 中按 Esc 回原位、无请求、不弹详情。
- 整块拖动的幽灵卡显示开始–结束范围。
- 聚焦任务块按 ⌥⇧↓ 延长 15 分钟，⌥↓ 后移 30 分钟。
- tsc / lint / vitest 全过；PR 描述写清用户可感知变化；CI 五项全绿后 squash 合并。
