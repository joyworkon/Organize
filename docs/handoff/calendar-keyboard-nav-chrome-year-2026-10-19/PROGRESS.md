# 完成报告

## 用户能感受到的变化

- 日历顶栏的「日 / 周 / 月 / 年」和「上一页 / 今天 / 下一页」换成共享按钮，Tab 过去能看到和其他地方一样的焦点环。手机上月视图按钮仍显示「议程」。
- 焦点不在输入框、也没有打开对话框时：← / → 翻页，`t` 回到今天，`d` / `w` / `m` / `y` 切日 / 周 / 月 / 年。按钮悬停提示里写了这些键。按住方向键会连续翻页。
- 年视图点「三月」进入 3 月；点某一天进入该日的日视图，不再弹出添加框。任务 / 倒数日圆点和今天高亮还在。
- 按 `?` 打开的帮助里多了「待办日历」这一组。

## 改动文件

- `apps/web/components/tasks/task-month-view.tsx`
- `apps/web/components/tasks/task-month-view.nav.test.tsx`（新）
- `apps/web/lib/tasks/calendar-keyboard.ts`（新）
- `apps/web/lib/tasks/calendar-keyboard.test.ts`（新）
- `apps/web/lib/hooks/use-hotkey.ts`（可选 `altKey`，handler 收到原始事件）
- `apps/web/components/layout/global-hotkeys.tsx`
- `apps/web/components/layout/global-hotkeys.test.ts`

## 测试数

- 新增 10 个测试：按键匹配 3、切日视图日期对齐 2、帮助清单 1、顶栏 / 键盘 / 年视图钻取 4。
- `apps/web`：`npx tsc --noEmit` 通过，`npm run lint` 通过，`npx vitest run` 为 2723 passed / 2 skipped。
- CI 五项全绿：verify、db-test、e2e-test、sw-e2e、collab-e2e。

## PR 与合并

- PR：https://github.com/joyworkon/Organize/pull/471
- 合并提交：`f4ca023`（squash 进 master）
- 分支 `feat/calendar-keyboard-nav-chrome-year` 已删除。本地已切回 master 并 fast-forward。

## 遗留问题

- 年视图不再提供「点日期就添加」。要添加时先进入日视图，再点空白或添加按钮。这是本轮约定，不是漏做。
- 年视图的月份标题用的是带焦点环的原生按钮，没有用共享 `Button`，避免 12 个月标题被 `min-h-11` 撑得过高。顶栏才是共享 `Button`。
- 日历页上按 `d` 会切日视图。若刚好在打全局 `g d`（跳到待办）的第二下，也会切一次视图。笔记列表的 `n` 与 `g n` 是同一类重叠，本轮没有另做互斥。
- 没有在本地浏览器里逐项看深浅色焦点环。CI 的 e2e 覆盖了日 / 周 / 月 / 年按钮点击和 `aria-pressed`。
