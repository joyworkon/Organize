# calendar-keyboard-nav-chrome-year-2026-10-19 — 日历顶栏控件统一 + 键盘翻页/切视图 + 年视图钻取

## 用户能感受到的目标
日历顶栏的「日/周/月/年」和「上一页 / 今天 / 下一页」用共享按钮组件，焦点环与别处一致。不碰鼠标也能用键盘：←/→ 翻页、`t` 回到今天、`d`/`w`/`m`/`y` 切视图。年视图里点月份标题进入该月，点某一天进入日视图（不再误开「添加」对话框）；全局 `?` 帮助里能看到这些日历快捷键。

## 现状问题（已查代码，master `8958081` / #470）
文件 `apps/web/components/tasks/task-month-view.tsx`：

1. **顶栏裸 `<button>`**（约 L1377–1392）：模式分段与上一页/今天/下一页都是手写 class，没有共享 `Button` 的 `focus-visible:ring`、统一高度与 `min-h`（桌面/触控）。此前多个日历任务明确写了「顶栏 Button 统一另开任务」。
2. **无页面级键盘导航**：翻页、今天、切视图只能点按钮。`useHotkey` 已在 TimeGridView 里用于 Esc 取消拖选，但 `TaskMonthView` 本体没有注册翻页/切模式快捷键。
3. **年视图钻取弱**（`YearView` 约 L1788–1850）：
   - 月份标题只是静态文字，不能点进月视图。
   - 日期按钮一律调 `onDateClick` → 打开「添加任务/倒数日」对话框；想看那天的安排反而弹添加，和常见日历（点日期进日/周）相反。
4. **发现性**：`apps/web/components/layout/global-hotkeys.tsx` 的 `PAGE_SHORTCUTS` 没有「待办日历」分组。

已有、不要重做：日/周时间网格拖动改期、空白拖选新建（#465）、边缘 resize（#468）、月视图 pointer 拖拽（#462）、全天条 chip 拖动、手机周/月议程降级。

## 目标行为

### A. 顶栏 chrome 统一（共享 Button）
1. `import { Button } from "@/components/ui/button"`。
2. 「日/周/月/年」分段：外层保留 `rounded-lg bg-muted p-1`；内部每个模式用 `Button`（`variant="ghost"` `size="sm"`，选中时 `bg-background` + `font-medium`，未选中 `text-muted-foreground`），保留 `aria-pressed`；文案仍是桌面「日/周/月/年」、手机「日/周/议程/年」（`md:hidden` / `hidden md:inline` 结构保持）。
3. 「上一页」「今天」「下一页」改用 `Button variant="outline" size="icon"`（今天可用非 icon，`size="sm"`），保留 `aria-label="上一页"` / `aria-label="下一页"` 与可见文案「今天」。
4. 给按钮补 `title` 快捷键提示（如上一页 `title="上一页（←）"`、今天 `title="今天（t）"`、日视图 `title="日视图（d）"`），**不要改**会影响 e2e 的可见文案与 `aria-label` 原文。

### B. 键盘导航（TaskMonthView）
在 `TaskMonthView` 用 `useHotkey` 注册（输入框/`isTypingTarget`、打开 dialog/menu/listbox 时让位——`useHotkey` 对输入已默认屏蔽；弹层打开时自行 `if (hasOpenDialog()) return` 或在 handler 开头判断）：

| 键 | 行为 |
|----|------|
| `ArrowLeft` | `step(-1)` |
| `ArrowRight` | `step(1)` |
| `t` | `goToday()` |
| `d` | `switchMode("day")`（并把 `selectedDate`/`cursor` 对齐到当前有意义的日期，见下） |
| `w` | `switchMode("week")` |
| `m` | `switchMode("month")` |
| `y` | `switchMode("year")` |

切到日视图时：以当前 `selectedDate` 为准；若从年/月切过来且只改了 cursor，保证 `selectedDate` 落在可见范围内（可复用/扩展现有 `switchMode`）。
修饰键（⌘/Ctrl/Alt）按下时不触发单键翻页（避免和浏览器/系统冲突）；`shift` 与方向键组合可忽略（本轮不做选区扩展）。
**不要**抢全局 `?`（已由 `GlobalHotkeys` 打开帮助）；本轮只扩展 `PAGE_SHORTCUTS`。

抽出可单测纯函数（新建 `apps/web/lib/tasks/calendar-keyboard.ts` 或放在组件旁测试文件）：
- `matchCalendarNavKey(e: { key, metaKey, ctrlKey, altKey, shiftKey }): "prev"|"next"|"today"|"day"|"week"|"month"|"year"|null`
  - 忽略带 meta/ctrl/alt 的事件；`t/d/w/m/y` 大小写不敏感；方向键 Left/Right。

### C. 年视图钻取
扩展 `YearView` props（由 `TaskMonthView` 传入，**不再**把 `onDateClick` 直接绑到日期按钮）：

1. **点月份标题**（「一月」…）：进入月视图——`setMode("month")` + `setCursor(new Date(year, month, 1))`。标题改为 `button`（或 `Button variant="ghost"`），`aria-label` 如「查看 3 月」。
2. **点日期格**：进入日视图——`setSelectedDate(date)` + `setMode("day")` + 必要时同步 `cursor` 到该月。**不要**再调用 `onDateClick` 打开添加对话框。
3. 有任务/倒数日的圆点标记、今天高亮保持不变；`title` 可改为「查看这一天」一类。
4. 若仍想从年视图快速添加：本轮**不做**（用户进日视图后点空白/添加即可）。PR 里写明即可。

### D. 帮助清单
在 `PAGE_SHORTCUTS` 增加一组：

```
page: "待办日历"
items:
  - ← / → ：上一页 / 下一页
  - t ：回到今天
  - d / w / m / y ：日 / 周 / 月 / 年视图
```

同步扩展 `global-hotkeys.test.ts` 的卫生检查（若有按 page 名断言则补「待办日历」存在性）。

## 改哪些文件
- 必改：`apps/web/components/tasks/task-month-view.tsx`（顶栏 Button、useHotkey、YearView 钻取）
- 必改：`apps/web/components/layout/global-hotkeys.tsx` + `global-hotkeys.test.ts`
- 建议新建：`apps/web/lib/tasks/calendar-keyboard.ts` + `calendar-keyboard.test.ts`（match 纯函数）
- 扩展：`apps/web/components/tasks/task-month-view.test.ts`（年视图点月份→mode/cursor、点日期→day；或轻量组件测）
- 一般不改：`calendar/page.tsx` 的加载/保存链路、`onDateClick` 在月/日/周上的添加行为（年视图不再走它）

## 约束
- 只用现有 design token 与共享 `Button`；不引入新 UI/快捷键库。
- 不改 TaskSchedule / 拖拽改期 / resize / 空白拖选 / 月 pointer 拖拽语义与现有 pointer 测试。
- 不在日历祖先加 `transform`/`contain`；不碰笔记/画布/document JSON/revision/队列。
- 保持 e2e：`.organize-calendar-screen`、模式可见文案「日/周/月/年」「议程」、`aria-label`「上一页」「下一页」。
- 不 force push、不直推 master；不杀 3000/3200；不覆盖 clone。PROGRESS.md 只留本地不提交。

## 验收标准
- 顶栏模式与翻页按钮是共享 `Button`，键盘 Tab 可见焦点环；深浅色正常。
- 焦点不在输入框、无 dialog 打开时：←/→ 翻页，`t` 回今天，`d/w/m/y` 切视图。
- 年视图：点「三月」进入 3 月的月视图；点某日进入该日的日视图，不弹添加对话框。
- 全局 `?` 帮助出现「待办日历」快捷键组。
- `tsc` / lint / vitest 全过；开 PR，CI 五项全绿后 squash 合并。

## 推荐分支
`feat/calendar-keyboard-nav-chrome-year`
