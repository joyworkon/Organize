# 进度：canvas-detach-block-to-free

状态：已完成并合并，2026-10-21。

## 用户能感受到的变化
- 版面中的正文、标题和图片可通过属性栏或右键「转为自由定位」抽出，保留原世界坐标附近的位置、宽度、模块 ID、完整内容、图片资源和样式。
- 支持全部为可转类型的多选；整批只产生一次事务，⌘Z / Ctrl+Z 一次恢复原列位置、结构、内容和选区；重做恢复自由选区。
- 抽出后沿用现有自由元素的拖动、缩放与「移入区块…」归位功能。
- 不支持的模块（列表、按钮、分隔线、嵌入、资料卡片）无入口；达到 100 个自由元素上限时整批拒绝并提示。
- 空列/空行/空区块复用 normalizeBoardAfterDeletion，页面始终保留可输入块。

## PR 与代码
- PR：https://github.com/joyworkon/Organize/pull/501
- 实现提交：102c2bf8dcb2c1f7c25adddd6443a31c8db955be
- squash 合并提交：cf2602a4721b51efb5cfc61ff213d6859611b5f0
- 合并时间：2026-10-21T11:28:43Z
- 仓库：/Users/k/Documents/ZCode/Organize
- 已切回 master 并 pull --ff-only，HEAD 为上述合并提交；本地/远程 feat/canvas-detach-block-to-free 均已删除。
- 仅提交 11 个产品代码和测试文件；docs/handoff 与本 PROGRESS 未提交；开 PR 后没有追加提交。

## 验证结果
- apps/web pnpm exec tsc --noEmit：通过。
- apps/web pnpm lint：通过，无 warning/error。
- apps/web pnpm exec next lint --dir lib --dir components --dir app --max-warnings 0：通过。
- apps/web pnpm exec vitest run lib/canvas components/canvas：50 文件、549 测试通过。
- 最终 store/动作回归：2 文件、30 测试通过。
- apps/web pnpm exec playwright test e2e/canvas-detach.spec.ts：最终 Chromium 2/2 通过，覆盖原屏幕位置、拖动、归位、单次撤销、多选右键与预览禁用。
- 首次单测图片夹具字段错误，修正为正式资源字段后通过。首次浏览器冷启动在列表初始化前点击新建失败，改为等待「还没有画布」后操作；后续两次 2/2 通过。
- CI：https://github.com/joyworkon/Organize/actions/runs/39590734509
- 五项全部 SUCCESS 后才 squash：verify、db-test、e2e-test、sw-e2e、collab-e2e。
- git diff --check：通过；产品目录无未提交改动。

## 模型、环境和遗留
- 所用模型：gpt-6.1-sol（任务指定）。未启动子 Agent，未发生空列清理/多选事务反复失败，无需建议换 gpt-6-astra。
- 没有可用的五小时/周额度查询工具，两窗口剩余均未知；未出现 429 限流。GitHub 状态查询曾两次遇到 TLS 网络错误，重试恢复。
- 测试用 3100 Node 服务（PID 44328）已关闭；3000/3200 进程未动。尝试注入独立 distDir，但 Next 实际沿用 .next；未修改 next.config/tsconfig。
- 浏览器截图仍在 apps/web/test-results/canvas-detach-属性栏抽出保留位置和内容，可拖动、一次撤销并移回区块-chromium/detached-property-bar.png（忽略的测试产物）。
- 本次临时服务脚本和 PR 正文保留在 /tmp/organize-canvas-detach-server.mjs 与 /tmp/organize-canvas-detach-pr.md，不含凭据。
- 既存 docs/handoff 本地改动保持原样，未 stash、覆盖或提交。
- 遗留：无已知产品问题；手机真机未额外验证，保持现有手机只读预览合同。
