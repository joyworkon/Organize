# PROGRESS — calendar-desktop-agenda-view

基线：master df20635 → 分支 feat/calendar-desktop-agenda-view（2026-10-22）。

## 进度
- [x] 读任务书 + 代码勘察（task-month-view / calendar-mobile-month / calendar-*.ts / e2e）
- [x] 建分支（stash -u → pull → branch → pop）
- [x] lib：buildRangeAgenda / buildOverdueAgendaTasks / keyboard a / calendarAddDate + 单测（32 过）
- [x] 组件 calendar-desktop-agenda.tsx（entryMeta 抽到 calendar-shared 手机/桌面共用）
- [x] task-month-view.tsx 接入（模式/快捷键/翻页/标题/加载更多）
- [x] tsc / lint / vitest 全绿（3870 过）
- [x] e2e calendar-agenda-view.spec.ts（5 条过；既有 9 个 calendar spec 32 条全过；明/暗/手机截图核对过）
- [x] 提交 cdf2c55（9 文件，+678/-48）并推送，PR #525 已开
- [x] CI 五项全绿（verify 4m47s / db-test 1m26s / e2e-test 13m9s / sw-e2e 4m4s / collab-e2e 20m17s）
- [x] squash 合并 PR #525 → master c75bd2b，特性分支已删，本地已回 master 并同步

## 完成（2026-10-22）
- 合并提交：c75bd2b（master）。PR：https://github.com/joyworkon/Organize/pull/525
- 截图（明/暗/手机）：本目录 agenda-desktop-light.png / agenda-desktop-dark.png / agenda-mobile-light.png
- 已知边界：日程模式从「当前选中日」起算（点过月格哪天就从哪天开始，回今天用「今天」按钮）；模式选择不持久化（现有无此机制，按任务书第 7 条）。

## 备忘
- 逾期组规则：isTaskOverdue 且截止日 < cursor（范围内不重复列）。
- 跨天口径与手机一致：每个覆盖日都出现，首日「HH:MM · 共 N 天」、续日「跨天 · 第 n/N 天」。
- 无模式持久化机制，不新增。
