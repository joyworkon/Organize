# 日历任务块右键菜单与快捷操作（calendar-event-context-menu-2026-10-21）

## 现状问题
- 任务列表里的任务卡（components/tasks/task-card.tsx）已有右键菜单（components/context-menu/context-menu-list.tsx 的 ListItemContextMenu：完成/置顶/标签/删除等），但**日历里的任务块完全没有右键菜单**。
- 在日历（apps/web/components/tasks/task-month-view.tsx 的月/周/日视图、calendar-mobile-month.tsx 移动端）里，想改日期、删掉、复制一个任务，只能打开 peek 面板逐项改，或者拖拽；没有「推到明天」「下周一」「清除日期」这类一步操作。
- 键盘聚焦到任务块时，只有 ⌥↑/⌥↓ 微调时间，没有删除/完成等快捷键。

## 目标行为（用户能感受到的）
1. 在月 / 周 / 日视图的任务块（全天条、定时块、月格里的条目、「更多」弹层里的条目）上**右键**，弹出统一样式的菜单：
   - 打开详情（打开现有 peek 面板）
   - 标记完成 / 取消完成（复用已有 toggleTaskDone + 撤销 toast）
   - 改期子项：今天、明天、下周一、清除日期（定时任务保留原时长和时刻，只换日期；清除日期即从日历移除，给撤销 toast）
   - 复制一份（同一时间创建副本，标题不变或加「副本」后缀，自行判断与现有任务复制/创建 API 一致即可；若后端没有现成复制能力，用现有创建任务路径实现，不新加 RPC）
   - 删除（复用 page.tsx 已有的 deleteTask，给撤销 toast；若现有删除不支持撤销，至少要二次确认或沿用任务列表的删除交互，保持一致）
2. 循环任务的投影实例（isRecurringProjection）：菜单里改期/删除/复制置灰或隐藏，并提示「请在原任务上修改」，与现有拖拽对投影的处理保持一致。倒数日条目：沿用现有倒数日菜单/peek 行为，不强行套任务菜单（如有简单的打开/删除也可加，保持一致即可）。
3. 键盘：聚焦任务块时 Enter 打开详情、Space（或 x）切换完成、Delete/Backspace 删除（带撤销）、Shift+F10 / ContextMenu 键打开同一菜单。不和日历已有的 n/t/d/w/m/y/方向键冲突，输入框内不触发。
4. 移动端（390 宽）：长按任务条目打开同一菜单（或底部菜单），不影响现有滑动翻页和点击打开。
5. 菜单视觉与任务列表右键菜单、画布右键菜单一致（共享 components/ui/context-menu.tsx / dropdown-menu 和设计 token）。

## 可能涉及的文件（以实际代码为准）
- apps/web/components/tasks/task-month-view.tsx（月/周/日渲染与键盘处理）
- apps/web/components/tasks/calendar-mobile-month.tsx
- apps/web/app/(main)/tasks/calendar/page.tsx（把 updateTask/deleteTask/创建任务等回调传进视图）
- apps/web/components/context-menu/context-menu-list.tsx（可抽一个共享的任务菜单组件，task-card 与日历都用；不改变 task-card 现有行为与选择器）
- 可新增 apps/web/lib/tasks/calendar-reschedule.ts（今天/明天/下周一/清除日期的纯函数，含时区/周起始日 weekStart）及单测

## 验收标准
- 月/周/日三个视图右键任务块都能出菜单，操作立即反映在日历上，撤销可恢复。
- 改期保持定时任务的时刻与时长；全天任务仍是全天。
- 循环投影实例不能被误改。
- 键盘与移动端长按可用；现有拖拽、点击打开 peek、勾选完成、快速新建、滑动翻页不回归。
- 新增单测（改期纯函数）+ 组件测（菜单项与回调）+ e2e（至少：右键改到明天、右键删除后撤销、键盘 Delete）。
- 本地 tsc / lint（零警告）/ vitest 全过；相关 e2e 通过；PR CI 五项全绿后 squash 合并。
