# Calendar quick create — progress (local only)

## Baseline and constraints
- Repository /Users/k/Documents/ZCode/Organize; branch feat/calendar-quick-create-popover.
- Synced master with --ff-only; verified 9bbba42 (#492) is an ancestor. Existing tracked handoff edits stashed and restored, untracked handoff files retained.
- No quota/usage query tool is available; five-hour and weekly remaining allowance unknown.
- TASK/PROGRESS/PROMPT remain local. No schema, auth, editor/document, revision, queue, or CRDT changes.

## Reconnaissance and decisions
- CalendarAddDialog owns task/countdown insert and time validation, but reloads after save; TaskMonthView owns mode, selected date and keyboard navigation.
- TimeGridView clears its pointer selection on pointerup; add a separate controlled creation preview so move/resize/capture behavior stays intact.
- MonthDayPopover uses nonmodal Radix Popover, w-72, border, shared shadow-md and collisionPadding=8. Use the same primitive with virtual anchor from selected rect and explicit originating focus target. Missing desktop anchor falls back to viewport center.
- Month cells and time columns can supply anchors; MonthDayPopover add must anchor to retained month cell (the add button unmounts). Mobile month agenda keeps its existing select-then-add interaction.
- Shared TaskDatePopover already supports date/time range, all-day and recurrence. Reuse it behind a human-readable schedule button. Creation preview follows accepted schedule edits.
- Desktop creation is nonmodal; <768 uses shared Dialog styled as bottom panel, safe area and visualViewport keyboard sizing. Existing narrow viewport hook follows the shell breakpoint.
- Persist first, merge returned row locally immediately, then dispatch existing change events. Failed insert never changes local events; card retains input and inline error. More options opens TaskInlineDetail via existing task query after successful task creation.
- N belongs in TaskMonthView because it owns selected date/view; useHotkey + hasOpenDialog + IME guards, no input shortcuts. Esc uses Radix layer dismissal and explicitly restores originating element.
- Read DESIGN.md, page-specs calendar contract, migration-plan visual/unity checks, tokens.json, UI responsibility guide, shared popover/date picker, inline detail, use-hotkey, calendar component/pointer/page tests and e2e configuration. New UI uses existing neutral tokens; no new UI dependency.

## Implementation / verification
In progress.

## Implementation complete; pre-PR verification
- Extracted CalendarQuickCreate; desktop virtual-anchor Popover / mobile bottom Dialog reuse the same content and existing primitives.
- Title, schedule, all-day, list, task/countdown tabs, Enter/IME guard, N navigation (including midnight), Esc focus recovery, more options and inline save failure implemented.
- Server-confirmed returned rows merge immediately; highlight lasts 2 seconds and reduced motion disables transitions. Crowded month lanes temporarily exchange visibility so the new task is shown; countdown moves to the visible chip slot. Schedule edits outside the current date range reveal the destination after creation. Incompatible sidebar filters switch to the saved task's destination.
- Pointer selection/move/resize existing paths retained; separate controlled creation preview follows draft title/schedule and clears on dismissal.
- Final local commands in apps/web: `npx tsc --noEmit` exit 0; `npm run lint` exit 0, zero warnings/errors; `npx vitest run` exit 0, 390 files passed + 1 skipped, 3232 tests passed + 2 skipped.
- Vitest includes existing expected diagnostics from gen-sw invalid-version and jsdom window.focus; no failing tests.
- Playwright Chromium: 7/7 passed (9.7s), including day/week drag→title→Enter exact placement; 390 mobile and 1440 desktop light/dark; edge collision, nested date layer, focus handoff, more options, countdown and crowded +N.
- Four screenshots copied into this local folder; visually inspected all themes/sizes. Fixed stretched checkbox caused by generic mobile Dialog button sizing. Browser emulation only; real iOS/Android soft keyboards not tested.
- Dev server started only on 3301 and closed via its own exec session. Ports 3000/3200 untouched. Temporary local Playwright config removed.
- Quota remains unknown (no query tool).

## PR / boundary follow-up
- PR #493: https://github.com/joyworkon/Organize/pull/493; first implementation commit a49ed51.
- `gh pr checks 493 --watch` started; waiting for all five checks, no merge attempted before green.
- Review found a 15-minute preview could clip its live title. Keep the exact 14px range while allowing its label to remain visible; new browser test asserts the title intersects the viewport.
- Protect an open/in-flight creation from another date callback changing its range/anchor.
- Expanded Chromium suite now 8/8 passed (15.5s). Re-running all required checks before committing this code/test follow-up. No documentation-only commits after opening PR.
- Follow-up code/test commit b50fc9e pushed to PR #493. Required checks re-run successfully: tsc exit 0, lint exit 0 with zero warnings, Vitest 3233 passed + 2 skipped (390 files passed + 1 skipped), Chromium E2E 8/8 passed.
- PR description updated to final scope and test counts. Final CI run: https://github.com/joyworkon/Organize/actions/runs/39518994098 (head b50fc9eb80f9625de76e6ce1906f3c94359dfddc).
- Quota discovery repeated at this phase; no account allowance query is exposed. Remaining five-hour/week allowance still unknown.


## 完成报告（2026-10-20 America/New_York）

状态：已完成并合并，无待办实现项。

### 用户能感受到的变化
- 桌面月/周/日点击或拖选后就地弹出创建卡，自动避让边缘；无锚点时回退到视口中央。手机为同内容底部面板，保留顶栏日期上下文，并处理安全区和 visualViewport。
- 所选月格/时间范围保留占位，标题、排期、全天状态随输入更新；短至 15 分钟的占位也不裁掉标题。Esc、点外面、关闭按钮取消并清理占位，恢复原格子焦点。
- 支持任务/倒数日、标题 Enter 保存（输入法确认除外）、共享日期/时间/重复规则编辑、全天和清单选择。更多选项创建成功后进入右侧任务详情。
- 保存返回行立即合并进日历，并短暂高亮；拥挤月格仍能看到新事件。失败不插入本地事件，保留输入和现场错误供重试。保存期间锁定草稿与锚点，防重复提交。
- N 在选中日快速新建，日/周使用下个整点；跨午夜、视图定位、输入框/其他弹层屏蔽都有覆盖。反馈尊重减少动态效果偏好。

### 改动文件（15）
- apps/web/app/(main)/tasks/calendar/page.tsx
- apps/web/app/(main)/tasks/calendar/page.test.tsx
- apps/web/app/globals.css
- apps/web/components/layout/global-hotkeys.tsx
- apps/web/components/layout/global-hotkeys.test.ts
- apps/web/components/tasks/calendar-quick-create.tsx（新增）
- apps/web/components/tasks/calendar-quick-create.test.tsx（新增）
- apps/web/components/tasks/calendar-mobile-month.tsx
- apps/web/components/tasks/calendar-mobile-month.test.tsx
- apps/web/components/tasks/task-month-view.tsx
- apps/web/components/tasks/task-month-view.test.ts
- apps/web/components/tasks/task-month-view.nav.test.tsx
- apps/web/components/tasks/time-grid-create.pointer.test.tsx
- apps/web/e2e/calendar-quick-create.spec.ts（新增）
- docs/ui-change-guide.md

### 实际验证
- apps/web 下 `npx tsc --noEmit`：通过，退出 0。
- apps/web 下 `npm run lint`：通过，零 warning/error，退出 0。
- apps/web 下 `npx vitest run`：390 文件通过、1 文件跳过；3233 测试通过、2 个既有跳过，退出 0。
- 本地 Chromium E2E：8/8 通过；覆盖拖选原位创建、短占位、月格边缘避让、手机面板、嵌套日期弹层、焦点交接、更多选项和倒数日。
- 1440×900 / 390×844，浅色/深色四张截图已逐一自查并保留于本地本目录。E2E 使用 reduced-motion 媒体偏好；手机底部面板与嵌套弹层验证通过。
- 最终 CI 运行 39518994098，head b50fc9eb80f9625de76e6ce1906f3c94359dfddc：verify / db-test / e2e-test / sw-e2e / collab-e2e 全部 SUCCESS。`gh pr checks 493 --watch` 成功退出后才执行合并；摘要保留在 ci.txt。

### PR、提交与仓库收尾
- PR #493：https://github.com/joyworkon/Organize/pull/493
- 合并时间：2026-10-21 00:15:44 UTC（纽约 2026-10-20 20:15:44）。
- Squash 合并提交：92809c0b8449084df63147deea05f61a01c263af。
- 原特性提交：a49ed51、b50fc9e；本地与远程 feat/calendar-quick-create-popover 均已删除。
- 当前分支 master，已执行 `git pull --ff-only`；HEAD 与 origin/master 同步到上述合并提交。
- 原有 docs/handoff 的已跟踪本地改动与任务开始时 stash 的内容逐项一致（git diff --quiet 3eb6c07205612ffb1af50c325815f35ad04aa11b -- docs/handoff 退出 0）。原有未跟踪文件保留。
- 本任务 TASK.md / PROMPT.md / PROGRESS.md、截图和日志全部只留本地，无文档/PROGRESS 单独推送提交。
- 自己启动的 3301 服务已关闭；没有操作 3000/3200 进程。临时 Playwright 配置已删除。

### 所用模型
- 实际执行为 Codex；系统上下文标识为 GPT-6 系列。
- 运行环境未向本会话暴露可核验的精确模型 ID，无法确认预期的 gpt-6.1-sol；因此不把预期型号当作已核实事实。
- 未派生子 Agent。

### 遗留问题 / 验证边界
- 无已知未完成的目标行为或功能问题。
- 390 宽为 Chromium 设备尺寸模拟，尚未使用真实 iOS/Android 软键盘或原生桌面壳验收；visualViewport 与安全区处理已有实现。
- 两个既有跳过用例未在本任务中启用；Vitest 有现有 gen-sw 负例和 jsdom window.focus 的预期诊断，但无测试失败。
- 五小时及周额度未知：环境没有额度查询工具；并未切换账号或兑换重置。
