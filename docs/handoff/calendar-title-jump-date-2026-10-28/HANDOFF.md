# HANDOFF：calendar-title-jump-date（ZCode GLM-5.3 → Grok CLI）

- 时间：2026-10-28 ~13:35 北京时间
- 原因：ZCode GLM-5.3 撞 5 小时额度（1308，16:06 北京时间重置），进程已退出。
- 分支：feat/calendar-title-jump-date（基于 master 91bb83c，尚无提交/PR）
- 已有未提交改动：
  - 修改：apps/web/app/globals.css、components/layout/global-hotkeys.tsx(+test)、components/tasks/task-month-view.tsx、lib/hooks/use-hotkey.ts
  - 新增：components/tasks/calendar-jump-date.tsx(+test)、components/tasks/task-month-view.jump.test.tsx、lib/tasks/calendar-jump-date.ts(+test)、e2e/calendar-jump-date.spec.ts
- ZCode 停前在跑 Playwright e2e / 复现脚本，结果未知；需重新验证。
