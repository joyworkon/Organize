# 进度

- 状态：**已完成并合并：PR #511 squash → master `f35f7d6`（CI 五绿：verify / db-test / e2e-test / sw-e2e / collab-e2e）；分支已删，master 已同步**
- 分支：`feat/calendar-allday-drag-create`（已合并删除；两个提交 9c7b052 功能 + d8ba8bd CI flake 修复，squash 为 f35f7d6）
- 基线 master：`4f0285b41f1d3292b26e7cbf4d51b18c264efa1b`（PR #510）
- 规划：Organize 接力看护；日历轮次；功能续做

## 时间线（Asia/Shanghai）
- 2026-10-22 03:36+：Codex gpt-6.1-sol 后台启动，日志 `/tmp/codex-calendar-allday-drag-create.log`
- 2026-10-22 ~03:43：Codex 勘察后撞 usage limit（89,033 tokens）；无 src 改动、无提交
- Codex 额度恢复约：2026-10-22 06:03 Asia/Shanghai（6:03 PM EDT）
- 2026-10-22 04:03：看护写 HANDOFF.md、改写 PROMPT.md，改派 ZCode GLM-5.3

## Codex 勘察摘要
- 空白区拖选手势缺失（月格 / 全天行）
- 需显式 `allDay` 于 create range，否则有 end 会建成定时
- 拟复用 #508 跨天预览/保存

## 当前 Agent
- 模型：ZCode GLM-5.3（`--mode yolo`）
- PID：`28882`
- 会话：`sess_3841d2cc-429f-480c-a5dd-62c152a3d549`
- 日志：`/tmp/zcode-calendar-allday-drag-create.log`
- 启动：2026-10-22 04:03:43 Asia/Shanghai
- 启动日志首行有 `ZCode Built-in missing` / `skipped (not-due)`（与既往成功跑一致，进程存活且 model-io 在写）

## ZCode 实现摘要（2026-10-22）
- `lib/tasks/calendar-drag-create.ts`（新）：拖选区间归一 / 文案 / 行命中（越界夹首末行）/ 周列段 / 矩形并集 + 单测
- `calendar-quick-create.tsx`：`CalendarCreateRange.allDay?: boolean`；`initialCalendarSchedule` 显式全天分支（首日 00:00 / 末日 23:59，同日 end=null）；缺省沿用旧启发式；单测补拖选场景（打开卡即区间全天并可直接保存）
- `task-month-view.tsx`：月格空白 pointer 拖选（5px 阈值、capture 起点格、跨周行矩形命中、每行虚线条+首段 role=status、Esc/pointercancel/lostpointercapture 取消、翻页/切模式兜底、吞兼容 click、select-none）→ `onDateClick(start, end, 首尾格包围盒, true)`；轻点路径原 3 参不动。TimeGridView 全天行：轻点单日全天、拖列跨天全天（列夹紧、独立泳道区间条、行高让位、Esc）；与 chip/+N/连续条/定时区互斥。`onDateClick` 统一 `CalendarDateClickHandler`（第 4 参 allDay?）
- `calendar/page.tsx`：透传 `allDay`
- e2e `calendar-allday-drag-create.spec.ts`（新）：月格拖 3 天→区间卡+预览 3 格+保存连续条宽>2.5 格；Esc 中途取消后轻点仍单日；周全天行轻点/拖列+`data-all-day-span`；日视图单列轻点
- e2e `calendar-quick-create-multiday.spec.ts`：`chooseRange` 点确定后补「等日期弹层卸载」断言（修 Escape 落在退出中弹层的时序 flake：本地 6-spec 集 1/3 复现 → 加固后多轮全绿）

## ZCode 验证
- tsc 0 错 / `next lint --max-warnings 0` 0 警 / vitest 全量 3551 过（418 文件）
- 全量 e2e（mock 构建）202 过；2 失败均非日历区：canvas 列宽拖动（隔离重跑过＝flake）、notes-callout 触屏 44px 命中测得 42.88（本地字体度量，master CI 同基线绿，非回归）
- 日历 6-spec 集加固后连续 8+ 轮全绿

## 不提交
- 本 PROGRESS.md 及 docs/handoff 全部改动（本地看护资料）

## CI 收尾记录
- 首轮 CI：verify/db-test/sw-e2e/collab-e2e 绿，e2e-test 红在**非日历**的 `notes-callout-toggle` 触屏用例（图标按钮 boundingBox 测得 43.7px < 44，重试仍红＝确定性；本地全量跑时也红过同一条 42.88）
- 根因：共享 `components/ui/popover.tsx` 的 `data-[state=open]:zoom-in-95`（150ms scale 0.95→1）入场动画未播完时测盒子，`min-height:44px` 不作用于 boundingBox；该 spec 未 emulate reducedMotion（日历系 spec 均有）
- 修复：该用例开头 `page.emulateMedia({ reducedMotion: "reduce" })`（`motion-reduce:animate-none` 生效），断言不变；本地 3/3 过，推后 CI 五项全绿
- 两个 e2e 时序坑已记入记忆 organize-e2e-pitfalls 第 11/12 条
