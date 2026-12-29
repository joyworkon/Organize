# PROGRESS — 构思画布：空白画布「快速开始」起步模板

分支：`feat/canvas-empty-starter-templates`。执行者：ZCode GLM-5.3。
结果：**PR #527 已 squash 合并（master `91bb83c`，2026-10-28），分支已删，master 已同步。**

## 阅读结论
- 已读 AGENTS.md / DESIGN.md / docs/ui-change-guide.md / docs/idea-canvas-usage.md / TASK.md；
  画布 model / commands / store / workspace / viewport / add-panel / connectors / layout 已通读。
- 现状：视口内有一块 `canvas-empty-hint`（「双击画布任意位置…」+ 空白页面 / 宣传落地页骨架两个按钮），
  e2e 不依赖它（只依赖添加面板的「新建空白页面 / 新建宣传落地页骨架」aria-label）。本任务用「快速开始」
  面板替换这块可编辑态空提示；只读空态文案「这张画布还没有内容」保留；会话关闭后退回一句双击提示。
- 事务：store.apply 一次 = 一条历史；命令纯函数 (doc) → { doc, focus }。连接线只连 freeItems。
- 可编辑判定：`interactive = !readOnly && !previewMode && !connectionsOnly`（手机 narrow → connectionsOnly）。
  load.phase !== "ready" 时整个工作区不渲染视口，天然满足「握手未完成不显示」。

## 改动面（已合并）
- [x] `apps/web/lib/canvas/starter-templates.ts`：5 个模板纯函数（头脑风暴 7 便签 / 流程图 4 节点 + 3 连接线 /
      看板一页三列 / SWOT 一页 2×2 / 项目计划三区块），`applyCanvasStarterTemplate` 一次产出，`isCanvasDocEmpty`
- [x] `lib/canvas/starter-templates.test.ts`（18 例）+ `components/canvas/canvas-starter-templates.test.tsx`（14 例）
- [x] `components/canvas/canvas-starter-templates.tsx` 面板；`canvas-viewport.tsx` 显隐接入（`starter` prop 替换
      onCreateBlank/onCreateLanding）；`canvas-workspace.tsx` 会话关闭态 + 一次 apply + 现场 computeScene → zoomToFit
- [x] `globals.css`：`.canvas-starter-*`（token/明暗/squircle/让开两侧浮层/auto-fit 1–3 列；
      卡片 pointer-events:none、按钮 auto——与旧空提示同约定，画布交互可穿透）
- [x] e2e `canvas-starter-templates.spec.ts`（6 例）；`canvas.spec.ts` `dblClickViewport` 先点「空白画布」关面板
- [x] docs/idea-canvas-usage.md、docs/ui-change-guide.md 同步
- [x] 附带安全修复（verify 门禁）：next 15.5.25→15.5.28；根 pnpm.overrides dompurify→^3.4.17、undici→^7.30.1

## 验证
- [x] tsc / lint 零警告 / vitest 449 文件 3915 例
- [x] e2e：新增 6 例 + 画布全家族 92 例 + ui-adoption 13 + a11y 3（依赖升级重建后复跑样例仍绿）
- [x] CI 五项（verify、db-test、e2e-test、sw-e2e、collab-e2e）全绿；e2e-test 首轮被 calendar-timed-overlap
      flake 打断（本地双主题通过，`gh run rerun --failed` 复跑通过，与本任务无关）

## 决策记录
- 面板替换而非叠加旧空提示：两个旧按钮的能力仍在添加面板「页面」组。
- 模板选中后不进入文本编辑（选中整页 / 中心便签）：先看到整体并适合视口。
- Esc 仅在焦点进入面板后生效（与笔记 #526 一致）；body 焦点下 Esc 仍是画布清选区语义。
- 卡片不拦截指针：双击第一下落在模板按钮上属面板的正确行为，canvas.spec 的双击用例改为先点「空白画布」关闭。
