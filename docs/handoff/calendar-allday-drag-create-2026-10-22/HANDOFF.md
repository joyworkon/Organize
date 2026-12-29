# HANDOFF — calendar-allday-drag-create

## 交接原因
- Codex gpt-6.1-sol 撞 usage limit，约 **2026-10-22 03:43 Asia/Shanghai**（日志末尾 ERROR ×2）。
- 额度恢复约 **2026-10-22 06:03 Asia/Shanghai**（ChatGPT 提示 try again at 6:03 PM EDT）。
- tokens used：89,033。无代码提交、无 PR、远端无分支。

## 上一 Agent
- 模型：Codex gpt-6.1-sol
- 日志：`/tmp/codex-calendar-allday-drag-create.log`
- 分支：本地 `feat/calendar-allday-drag-create`（相对 master 无新 commit）
- HEAD / 基线：`4f0285b41f1d3292b26e7cbf4d51b18c264efa1b`（PR #510 canvas-free-sticky-notes）

## 已完成（仅勘察，无实现）
Codex 已切到指定基线并创建分支，确认两个缺口后计划动手，随后撞限：
1. **空白区域缺少拖选手势**：桌面月格空白仍只有单击新建；日/周全天行空白无 click/pointer 创建。
2. **快速新建需要显式全天标记**：`initialCalendarSchedule` 当前「有 end ⇒ 非全天」；拖选多日若只传 `end` 会建成定时区间。须扩展 `CalendarCreateRange`（建议 `allDay?: boolean`）。
3. 计划复用 #508 已有跨天全天预览与保存逻辑，补月格 + 全天行拖选两层。

详见 TASK.md 现状问题与建议改动面。相关文件已浏览：`task-month-view.tsx`、`calendar-quick-create.tsx` / test、e2e `calendar-quick-create*.spec.ts`、`calendar-allday-span.spec.ts` 等。

## 未完成
- 全部实现（月格拖选、全天行 click/拖列、`CalendarCreateRange.allDay`、单测/e2e、开 PR、CI 五项绿后 squash 合并）。

## 下一 Agent
- **ZCode GLM-5.3**（`--mode yolo`），从本 handoff 续做同一分支。
- 不要重做 #502 / #505 / #508 / #510；不要杀 3000/3200；PROGRESS.md 只留本地不提交。
- Codex 恢复后下一**新**任务再切回 Codex；本任务继续由 ZCode 收尾即可。

## 下一步（实现清单）
1. 扩展 `CalendarCreateRange` + `initialCalendarSchedule` + vitest（全天跨日分支；原「有 end → 定时」留给时间网格）。
2. `task-month-view.tsx`：月格空白 pointer 拖选（阈值、跨行、高亮）→ `onDateClick` + `allDay`；轻点保持单日全天。
3. TimeGrid 全天行：空白 click 单日全天；拖相邻列跨天全天 + 拖选反馈；勿挡正式全天条/改期。
4. `calendar/page.tsx` 透传 `allDay`；本地 tsc / lint / vitest；开 PR；等 CI 五项全绿后 squash-merge。
