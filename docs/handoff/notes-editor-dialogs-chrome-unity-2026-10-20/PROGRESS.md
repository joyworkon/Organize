# notes-editor-dialogs-chrome-unity — 完成报告

## 用户能感受到的变化

1. 打开块上的「评论 / 编辑建议 / 移动到 / 万事问 AI / AI 速记」时，关闭钮、主操作和次要操作与历史版本、气泡工具栏同一套：焦点环、禁用态、主色主按钮。停止录音是红色危险按钮。窄屏上这五种对话框改为居中卡片，不再贴底。
2. 手机上看笔记、打开目录（且正文至少两个标题）时，和阅读页一样有底部「目录」抽屉。桌面左侧刻度，以及「关过才隐藏」的目录偏好不变。

## 改动文件

- `apps/web/components/editor/editor-dialogs.tsx`
- `apps/web/components/editor/editor-dialogs.test.tsx`（新建）
- `apps/web/app/globals.css`（去掉会盖住共享 Button 的评论/建议裸按钮皮肤；Mermaid / 嵌入等旧弹层规则保留）
- `apps/web/app/(main)/notes/[id]/page.tsx`
- `apps/web/app/(main)/notes/[id]/page.test.tsx`
- `apps/web/components/toc/toc-minimap.tsx`（抽屉关闭钮改为共享 Button）

## 测试

本地 `apps/web`：`npx tsc --noEmit`、`npm run lint`、`npx vitest run` 全过。vitest 344 files passed / 1 skipped，2800 tests passed / 2 skipped。其中本任务新增 10 条（对话框 9，笔记页 `mobileSheet` 1）。

CI 五项全绿后 squash 合并：verify、db-test、e2e-test、sw-e2e、collab-e2e。

## PR 与合并

- PR：https://github.com/joyworkon/Organize/pull/475
- 合并提交：`2c56061` `feat(notes): share dialog chrome for block actions and the mobile contents drawer (#475)`
- 当前在 master，已与 `origin/master` 快进对齐。

## 遗留

- 块内 Mermaid、嵌入、HTML、按钮块、附件面板仍是旧 `editor-dialog` 壳，不在本任务范围。
- 目录抽屉的浮动「目录」入口和章节列表项仍是裸 button；只把抽屉关闭钮换成了共享 Button。
- 少于两个标题时目录组件不渲染，窄屏也没有抽屉入口。这是 `TocMinimap` 原有规则。
- 没有在浏览器里手点这五种对话框；单测覆盖了壳、主按钮、关闭、评论空态与发送、建议过期接受、移动重试和录音停止钮。
