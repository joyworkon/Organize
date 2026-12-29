# PROGRESS — 日历标题点选跳转日期

本地记录。未提交。

## 用户能感受到的变化

日历顶栏标题可以点。标题旁有下拉箭头，点标题或按 `g` 会打开迷你月历：桌面是 Popover，窄屏是底部 Dialog。选中一天后面板关闭，当前视图落到这一天：

- 日视图停在该日
- 周视图停在包含该日的那一周
- 月视图停在该月，并选中该日（方向键和 `n` 从这一天继续）
- 年视图改开该日的日视图
- 日程从该日起显示 30 天，并滚到当天分组

迷你月历跟随「显示」里的周起始日和是否显示周末。今天和选中日能分开看，有任务或倒数日的日子有小圆点。面板里用方向键移动、Enter 确认，Esc 关闭并把焦点还给标题。`g` 不跟 `t`、翻页方向键、模式键抢，输入法合成时也不抢。

## PR 与合并

- PR：https://github.com/joyworkon/Organize/pull/528
- 合并提交：`2f9d0b197d12adda157e0917ac5fc07c9498722d`（`feat(calendar): 点日历标题或按 g 跳转到日期 (#528)`）
- 本地 `master` 已快进到该提交，与 `origin/master` 一致。未 force push，未直推 master。特性分支未删。

## 验证

- `apps/web`：`npx tsc --noEmit` 通过
- `apps/web`：`npx next lint --dir lib --dir components --dir app --max-warnings 0` 无警告
- `apps/web`：`npx vitest run` 全量 3939 通过，2 跳过
- 新 e2e `e2e/calendar-jump-date.spec.ts` 5 条通过
- 标题改成按钮后的回归：`calendar-quick-create`、`calendar-allday-drag-create`、`calendar-unscheduled-tray` 共 14 条通过；日程标题相关 2 条通过
- CI 五项全绿（run 40641178333）：verify 3m25s、db-test 2m29s、e2e-test 15m25s、sw-e2e 3m49s、collab-e2e 10m33s

## Agent

Grok CLI grok-4.7
