# 进度：笔记标注块与折叠块体验升级

分支：`feat/notes-callout-toggle-blocks`（自 master@72cc5d5 切出）

## 调研结论（已完成）
- 上游 `@tiptap/extension-details` 已自带：Enter 在收起 summary 末尾 → 在 details 块后新建同级段落；空 summary Backspace → `unsetDetails` 解包；ArrowRight/Down GapCursor。缺：Mod+Enter、三角 aria-expanded/aria-label、可见聚焦环。
- packages/ 与 collab-server 无 callout schema；tone 仅 web 端。
- 斜杠菜单「标注」「折叠列表」已有；块操作菜单「颜色」flyout 加 tone。
- 旧文档兼容：tone 仅非 default 写 `data-tone`；emoji 空串 = 无图标。

## 计划改动
- [x] 切分支、PROGRESS
- [x] `callout.tsx`：Popover + 搜索 + 方向键 + 移除图标 + tone + 只读禁用（工作区未提交）
- [x] `details-keyboard.ts`：OrganizeDetails NodeView + aria；DetailsKeyboard Mod+Enter（工作区未提交）
- [x] `globals.css`：图标按钮化、popover、data-tone、details 三角聚焦环（工作区未提交）
- [x] `block-action-menu.tsx` 颜色 flyout「标注色调」（工作区未提交）
- [x] export html/md：tone / 空图标（工作区未提交）
- [x] 单测 + e2e `notes-callout-toggle.spec.ts`（工作区未提交；**尚未跑通验证**）
- [x] tsc/lint/vitest/e2e → 提交 → PR → CI 五绿 → squash 合并

## 记录
- 2026-10-21：开始执行。
- 2026-10-21 17:14 北京时间：ZCode GLM-5.3 撞 5 小时上限（1308），进程退出；已写 HANDOFF / RESUME-PROMPT；重置约 **19:20:49 北京时间**，届时同一 ZCode 续做验证与 PR。未改派。

## 2026-10-21 06:49 EDT 续做验证（GPT-6 当前会话）
- 完成 TASK 对照：Callout 图标搜索/方向键/Tab/Space/Enter/Escape/点外关闭、移除重开、动态只读撤权、五种色调、块菜单转换与色调；Details summary 快捷键、可 Tab 三角按钮、Enter/Backspace 边界。
- 修复真实浏览器快速重开退出动画期间不再自动聚焦的问题；移除多余异步 editor.focus；NodeView 按钮事件独立于正文键位。
- 兼容：缺省 tone=undefined，序列化 JSON 不新增键；旧 HTML 保留原 emoji 属性；Yjs 实例间色调/恢复默认同步通过；不改保存链和服务端。
- 本地：tsc --noEmit 通过；pnpm lint 通过；pnpm test 全量 404 passed / 1 skipped，3388 passed / 2 skipped；NEXT_PUBLIC_MOCK_BACKEND=true ORGANIZE_E2E=true pnpm exec next build 通过。
- 生产模式 Playwright：notes-callout-toggle.spec.ts（4项）+ note-slash-menu.spec.ts（1项）+ note-multi-block-actions.spec.ts（2项），7 passed；390px 触屏深浅色截图已查看。
- 日志在 /tmp/organize-callout-{tsc,lint,vitest,build,e2e-final}.log；临时复现脚本 /tmp/organize-callout-repro.cjs（未入库）。自建3100 dev已停止；未碰3000/3200。
- 额度查询工具未提供，五小时/周额度均未知。未启动额外 Codex 进程或子 Agent。
- 下一步：仅提交13个apps/web文件 → push → PR → 等verify/db-test/e2e-test/sw-e2e/collab-e2e全部成功 → squash合并 → master pull、删分支。历史handoff未纳入。

- 2026-10-21 06:50 EDT：提交 7642e1ad9477cec3d4dc64616052c1880d6e74e4，仅13个apps/web文件。PR #500：https://github.com/joyworkon/Organize/pull/500 。等待五项CI；未推文档提交。

## 已完成（2026-10-21）
- PR #500 已 squash 合并：https://github.com/joyworkon/Organize/pull/500
- 合并提交：d60fff4f312b23df38f5e0d753c6cbf54ceabe79；CI run 39587515943 的 verify、db-test、e2e-test、sw-e2e、collab-e2e 全部 completed/success。
- 已切回 master 并 git pull --ff-only origin master；本地和远程特性分支已删除。apps/web 无未提交改动。
- 历史 handoff 文件在切分支前后状态清单完全一致，未提交、未丢弃；无切换阻塞，无需 stash。
- 最终生产模式相关 E2E 7 passed，全部本地验证退出码为 0。无遗留阻塞。
- 执行模型：GPT-6（当前会话）；没有启动额外 Codex CLI/进程或子 Agent。额度工具不可用，五小时/周额度未知。
