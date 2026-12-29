# 进度与决策

- 任务：完整实现 TASK.md；只提交源码/测试，PR 五项 CI 全绿后 squash merge。
- 基线 master eedc7568dbc03d2e4eb149992b098db52d99934c；已 stash -u、pull --ff-only、建立 feat/calendar-timed-overlap-fold、stash pop。原有 handoff 修改全部保留。
- 已读 AGENTS.md、DESIGN.md、ui-change-guide、日历 page-specs、TASK、现有全天/定时布局、指针与 e2e 测试。
- 额度查询：当前工具中没有五小时/周额度接口，剩余未知。
- 设计：抽出纯定时布局函数并保留原组件导出兼容；重叠簇最多 3 泳道，折叠计数按隐藏任务数，宽度按 min(原泳道数,3)。createdId 在所属簇内交换整条泳道，避免同 lane 事件重叠。
- UI：复用 MonthDayPopover，定时簇标题/aria 含日期和时间范围；稳定 data-timed-overlap-more。保留现有任务勾选、peek、菜单和长按事件路径。
- 待办：实现与测试、tsc/lint/vitest/build/相关 e2e、PR/CI/合并。

## 本地验证（实现阶段）
- 新增纯函数 11 个用例、组件/指针 5 个用例；原 task-month-view 相关共 82 项通过。
- 全量 Vitest：425 files passed / 1 skipped；3610 passed / 2 skipped。
- tsc --noEmit 通过；next lint --dir lib --dir components --dir app --max-warnings 0 通过。
- 新增 E2E 深浅色各一条，均覆盖日/周 +N、全部列表、勾选、右键菜单、隐藏项 peek；待构建后运行。
- 实证：React portal capture 仍能由根长按 hook 接收，已有显式 onContextMenu 回调处理右键；无需另建长按路径。
- 项目 calendarDayKey 使用 0-based 月份的内部 key（10 月为 9），保持原 key 合同，不改为 ISO。
- 当前没有额度接口，五小时/周剩余仍未知。

## E2E 与提交前审阅
- 16 条既有相关 E2E 全通过；新增深浅色两条首次通过（各含日/周、勾选、右键、peek）。最终 18 条组合回归运行中。
- 新测试选择器已避开同日无关示例任务与同时挂载的手机节点；从可见 id 差集确定被折叠项，避免假定同时间任务的加载顺序。
- 已暂存且仅暂存本任务 5 个源码/测试文件，git diff --cached --check 通过，无 handoff 文件。
- PR 描述采用 pr skill 模板，标题/摘要先写用户可感变化；待最终 E2E 通过后提交开 PR。

## PR / CI
- 最终组合 E2E：18 passed (48.1s)。已检查深浅色周视图截图：+N 和完整任务弹层可读。
- 最终 tsc 通过；构建通过；暂存 diff 检查通过。
- 已提交源码/测试 5 文件：7aae7ec653b653e919803572ed6582fd74c18e69。
- PR：https://github.com/joyworkon/Organize/pull/514
- 当前等待 verify / db-test / e2e-test / sw-e2e / collab-e2e 五项全绿。尚未合并。
- handoff 原有文件与本进度均未提交，apps/web 工作区干净。
- PR 后最终确认：18 条组合 E2E、最终 tsc 全部通过，源码/测试无额外未提交修改。
- CI run 39696287219：db-test 已绿；e2e-test 已进入 Run Playwright smoke；collab-e2e 后端启动完成正在构建；verify / sw-e2e 继续运行。

## 完成
- CI 五项全部通过（PR head 7aae7ec）：verify 4m12s / db-test 1m29s / e2e-test 10m53s / sw-e2e 3m43s / collab-e2e 12m1s。
- PR #514 已 squash merge：https://github.com/joyworkon/Organize/pull/514
- 合并提交：f0f2bdf0def356e80f8aff36cedb2ccc148c96cc。
- 本地与远程 feat/calendar-timed-overlap-fold 均已删除；当前 master 已 pull --ff-only，HEAD 为上述合并提交。
- 源码/测试工作区干净；仅原有与本任务 handoff 本地文件有修改/未跟踪，均未提交。TASK.md 与本进度仍在。
- 已实现 TASK 全部目标；无已知遗留。无 DB/RLS 或笔记/画布变更。
- 验证日志：tsc.log / lint.log / vitest.log / build.log / final-targeted.log / final-e2e.log；最终 E2E 截图在 apps/web/test-results/calendar-timed-overlap-*。
- 当前没有五小时/周额度查询工具，剩余未知。
- 所用模型：Codex gpt-6.1-sol。
