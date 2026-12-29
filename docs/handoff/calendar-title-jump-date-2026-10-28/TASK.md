# 日历标题点选跳转日期

## 现状问题
日历顶栏标题（如「2026年10月」「10月20日–26日」「2026年」）只是纯文案 `<h2>`，用户想跳到任意远日只能连点「上一页/下一页」，或先回「今天」再翻。手机月视图虽有迷你月历，但日/周/年/日程与桌面各模式都没有「直接选日期」入口。Google / Apple / Outlook 日历都支持点标题（或旁侧小按钮）弹出迷你月历跳转。

## 目标行为（用户能感受到）
1. 点顶栏标题（或紧挨标题的下拉按钮）打开「跳转到」面板：迷你月历 + 上/下月翻页；年视图模式下可先选年再选月。
2. 点某一天：关闭面板，视图跳到该日（日视图 → 那天；周视图 → 含该日的那一周；月视图 → 该月并选中该日；年视图 → 打开该日的日视图；日程视图 → 以该日为起点的 30 天窗口并滚到该日分组）。
3. 键盘：`g` 打开同一面板（与「今天 t」并列，记在 title/aria）；面板内方向键在日期格间移动，Enter 确认，Esc 关闭并还焦点给触发器。
4. 迷你月历尊重「显示」选项的周起始日与是否显示周末；今天有主色圆点/底，选中日有描边或实心态；有任务/倒数日的日子可有小圆点（与手机迷你月历 `calendarDayMarkers` 同口径，可读当前可见任务集合）。
5. 只用现有 token / Button / Popover（桌面）或 Dialog（手机窄屏，与快速新建同模式）；不新建设计系统组件。

## 建议改动文件
- `apps/web/components/tasks/calendar-jump-date.tsx`（新）：迷你月历面板 + 触发器；纯展示与选日回调
- `apps/web/lib/tasks/calendar-jump-date.ts`（新，可选）：`jumpCursorForMode(mode, date, weekStart)` 把目标日映射为各模式的 cursor/selected
- `apps/web/components/tasks/task-month-view.tsx`：标题改为可打开的触发器；接入 `g` 快捷键（与现有 d/w/m/y/a/t/←/→ 并列，IME 合成时勿抢）
- `apps/web/lib/tasks/calendar-agenda.ts` 或 view-options：复用 `monthCellsForView` / `calendarDayMarkers`，勿复制月格算法
- 单测 + e2e（mock）：打开/选日/各模式落点/键盘 g/Esc/周起始与隐藏周末

## 不做
- 不改任务/倒数日 schema、RPC、revision、队列
- 不改 blockId / 文档 JSON；不在日历祖先加 transform/contain
- 不为排版重建无关编辑器；不改现有 e2e 选择器语义（顶栏「今天」「上一页」等保留；模式按钮 title 保留）
- 不做 API/加载诚实性；不做 ICS 导入导出、工作时间阴影（可另开任务）

## 验收标准
- [ ] 桌面各模式点标题可跳到任意日；手机窄屏用底部 Dialog，内容同一套迷你月历
- [ ] 五种模式落点正确（见目标行为 §2）；日程视图滚到目标日分组
- [ ] `g` 打开、Esc 关闭还焦点；与 t/方向键/模式键不冲突
- [ ] 尊重 weekStart / showWeekends；今天与选中态清晰；有安排日有圆点
- [ ] tsc / lint 零警告 / 相关 vitest 全绿；新增 e2e 覆盖主路径
- [ ] 开 PR，CI 五项全绿后 squash 合并；不 force push、不直推 master
