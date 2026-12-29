# 重复任务日历投影进度

- 仓库：/Users/k/Documents/ZCode/Organize
- 基线：master f961ea9b47101cf780f0cb4ba65c193159230a57（#486），已 checkout/pull --ff-only；未提交的既有交接文件未阻挡切换，完整保留。
- 工作分支：feat/calendar-recurring-occurrences
- 额度：没有可用的五小时/周额度查询工具，剩余额度未知。没有创建子 Agent。
- 模型：gpt-6.1-sol，已从当前会话 turn_context.model 核验。

## 勘察

1. calendar/page.tsx → useTaskWorkspaceData → workspace.ts 的 fetchTaskWorkspace 分页加载当前用户 tasks（1000 行/页，安全上限 10000），无日期范围过滤，不需要额外补拉重复源任务；scope/list 筛选继续由现有代码负责。
2. TaskRecurrenceRule 只有 frequency + interval: 1，没有 until/count；DB 完成后生成下一条的语义不变。纯日期函数可验证 interval>1，但不扩展持久化规则类型。
3. 月视图 42 天格采用 layoutWeekSegments；周/日共用 TimeGridView + layoutDayTimedEvents；手机月议程和手机周 DayView 独立渲染，全部需要接入。月格 +N 弹层亦需读投影并打开源任务。
4. 拖拽入口：startMonthDrag/startChipDrag/startTimedDrag；定时块 startResize 和 Alt+方向键亦是写入口，全部对投影禁用。月 endDrag 与 TimeGrid endDrag 仍沿用原回调，仅真实任务可进入。
5. 倒数日 annualOccurrenceDate 按年夹取 2/29；本次不动倒数日代码。任务以 recurrence.ts nextOccurrence + clampMonthEnd 从原始日锚定推进，防止 31→28→28 漂移。
6. calendar-keyboard.ts 为日期翻页/视图切换，无任务 id 导航；虚拟发生沿用 button 键盘激活并传源任务。
7. 年视图只保留真实任务圆点，不展开投影。月/周/日按可见范围展开，每源最多 400 个；区间前的旧源直接跳到邻近周期，避免逐日扫描。
8. 已读 task-month-view 的布局/交互、现有月格 pointer/popover/nav 测试、time-grid create/resize/convert pointer 测试及 ui-adoption 日历 e2e 路径；新投影标记 data-recurring-projection，原真实任务选择器保持。

## 实现结果

纯函数、月/周/日/手机议程渲染和只读交互均已完成。PROGRESS/TASK/PROMPT 仅本地，未提交。

## 本地验证（阶段）

- 新增纯函数/组件测试 32 项通过；现有月格 pointer 与时间网格 create/resize/convert 测试通过。
- apps/web: npx tsc --noEmit 修正测试 due_date 可空类型后通过；npm run lint 零 ESLint 警告/错误。
- apps/web: npx vitest run：373 文件通过、1 文件跳过；3092 项通过、2 项跳过。测试输出含既有 window.focus/jsdom 和 gen-sw 负例诊断，不影响通过。
- 曾误在根目录执行 npx tsc --noEmit，未调用项目 TypeScript；随后按要求在 apps/web 重新执行并通过。无依赖文件改动。

## 提交前复验

- 最终全量 Vitest 再次通过：373 文件通过、1 跳过，3092 项通过、2 跳过（新增 32 项）。
- npx next build（NEXT_PUBLIC_MOCK_BACKEND=true / ORGANIZE_E2E=true）：通过。
- npx playwright test e2e/ui-adoption.spec.ts --grep 'calendar modes'：1 项通过。
- 浏览器操作验证：新建每周定时任务 → 下周虚拟发生 → Enter 打开源任务；暗色月/日、390×844 手机议程，虚拟发生无 resize、Alt+Shift+↓ 不改期、手机点击打开源任务：通过。
- 已检查浅色月、暗色日、暗色手机议程截图；截图留在本交接目录，不提交。
- 阶段额度：当前会话元数据五小时 used=39%，剩余 61%；周 used=22%，剩余 78%。这是阶段读取，没有后台 Hook。
- 本地仅启动本任务 3100 测试服务器，未触及 3000/3200 进程。

## PR 阶段

- 代码提交：a8f6f6d feat(calendar): project recurring task occurrences in visible range。
- PR：https://github.com/joyworkon/Organize/pull/487
- 提交仅包含 6 个代码/测试/责任映射文件，没有提交本地交接文件。开 PR 后不推纯文档提交。
- 本任务启动的 3100 测试服务器已停止；没有触及 3000/3200。
- gh pr checks 487 --watch 完成：verify/db-test/e2e-test/sw-e2e/collab-e2e 全部 SUCCESS。监看期间一次 TLS bad record MAC 断线，重连后正常结束；无 CI 失败或重跑。

## 完成报告（2026-10-20）

### 用户能感受到的变化

- 未完成的重复任务在月视图 42 天格、周/日时间网格、手机议程显示后续预计发生；翻到下周/下月仍然可见。真实与预计发生都有重复图标。
- 预计发生使用虚线边框、背景/次级文字 token，不叠加降低文字透明度；无障碍名称包含「重复 · 预计 M月D日」，悬停提示修改作用于整个系列。
- 点击或 Enter 激活预计发生会打开源任务速览；预计发生不能拖动、resize、键盘改期或从手机「改期」。真实任务拖拽、resize、跨区转换、空白拖选与倒数日交互的既有测试通过。
- 月末从原始日锚定，1/31 → 2/28（闰年 29）→ 3/31 → 4/30；2/29 年重复也保留原始锚点。定时任务保留时长并参与现有 lane。

### 改动文件（PR 共 6 个）

1. apps/web/lib/tasks/recurrence.ts：带步数的现有日期推进 + occurrencesBetween。
2. apps/web/lib/tasks/recurring-occurrences.ts：日历只读投影、唯一虚拟 id、源任务映射。
3. apps/web/lib/tasks/recurring-occurrences.test.ts：22 项纯函数测试。
4. apps/web/components/tasks/task-month-view.tsx：四类视图/更多弹层渲染、图标、点击映射、写入口保护。
5. apps/web/components/tasks/task-month-view.recurring.test.tsx：10 项组件/指针测试。
6. docs/ui-change-guide.md：新增日历投影责任与交互约束映射。

### 最终验证与合并

- apps/web 下 npx tsc --noEmit：通过。
- apps/web 下 npm run lint：通过，零 ESLint 警告/错误（工具自身 next lint 弃用提示不影响结果）。
- apps/web 下 npx vitest run：3092 passed / 2 skipped；373 测试文件通过 / 1 跳过；新增 32 项。
- mock 生产构建：通过。日历相关现有 Playwright：1 passed。额外浏览器操作及本地截图检查见上文，浅/暗色和手机议程均验证。
- PR：https://github.com/joyworkon/Organize/pull/487
- CI：https://github.com/joyworkon/Organize/actions/runs/39472133003
- 五项 verify / db-test / e2e-test / sw-e2e / collab-e2e 全部通过后执行 squash 合并，未跳过门禁。
- 合并时间：2026-10-20 18:20:20 UTC。
- 合并提交：9b324ef818d8f06bd242a92f9468a71d9c26d05b。
- 最终仓库：/Users/k/Documents/ZCode/Organize，当前 master，HEAD 与 origin/master 均为上述合并提交；已 git pull --ff-only。
- 本地/远程 feat/calendar-recurring-occurrences 分支均已删除。代码和责任映射无未提交改动；仓库原有其他交接文件改动完整保留。
- 实际模型 id：gpt-6.1-sol（当前会话 turn_context.model 核验）。
- 完成阶段额度：五小时剩余 51%；周剩余 77%（读取当前会话最新元数据，无后台监测）。
- 本次未 force push、未直推 master、未修改 schema/RLS/migration/保存协议，也未触及 3000/3200 进程。开 PR 后没有追加提交。

### 遗留问题与验证边界

- 无本任务遗留阻塞项。
- 真机触屏未验证；手机结果为 Chromium 390×844 viewport 验证。
- 年视图按任务授权选项只显示真实任务圆点，不展开预计发生。
- recurrence_rule 持久化仍固定 interval=1，无 until/count；展开函数独立支持正整数 interval，但本任务未扩展编辑能力或 DB 规则。
- 沿用现有浏览器本地日历时区与任务全量加载 10000 行安全上限，本次未改变这些原有合同。
- TASK.md / PROMPT.md / PROGRESS.md 和四张本地截图均未提交；截图在当前交接目录。
