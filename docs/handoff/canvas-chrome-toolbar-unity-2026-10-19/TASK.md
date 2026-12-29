# 任务：构思画布工作区 Chrome / 工具条 / 属性栏与设计系统 Button 统一

> 执行 Agent：Codex（ChatGPT App CLI 0.163，模型 **gpt-6.1-sol**）
> 难度：中（多处原生 button → 共享 `Button`；缩放簇与工具态可见性；属性栏动作按钮；不动 viewport/命中/CAS）
> 规划：Organize 接力看护 / 五狗；方向：笔记 / **构思画布** / 日历 UX（用户可感知的视觉与交互统一）

仓库：`/Users/k/Documents/ZCode/Organize`。基线：master（刚合并日历日网格 `#459` / `3707567`，以 `git pull` 后的最新 master 为准）。只做下面这一件事，不要扩大范围。

## 当前问题（用户能感受到）

打开 `/canvas/[id]` 编辑页时，顶栏撤销/重做/预览、左侧添加面板工具钮、右下角缩放簇、右侧属性栏动作、草稿/冲突横幅按钮、云端版本对话框按钮，全部是**自制** `.canvas-tool-btn` / `.canvas-prop-btn` / `.canvas-banner-btn` 原生 `<button>`，没有走全站共享的 `Button`（`@/components/ui/button`）。

对比：侧栏、SW 提示、笔记标签条等早已用 `Button` 的 ghost/outline/default/destructive + `size="icon"`，带统一的 `focus-visible:ring`、禁用态、移动端 `min-h-11` 触控。画布工作区看起来像「另一套产品」：

- 缩放区：「− / 百分比 / + / 100% / 适合」密度与焦点环和其它页不一致；百分比只是只读文案，与两侧按钮视觉权重脱节。
- 工具态：选择工具（清选区）没有 `aria-pressed` / 选中外观；预览按钮虽有 `aria-pressed`，样式仍是自制 tool-btn，按下态不明显。
- 属性栏：「删除」「移入区块」「替换图片」等危险/主操作没有 destructive / default 变体，危险操作靠 `.canvas-prop-danger` 下划线伪装，和全站确认/危险按钮语义不一致。
- 草稿/冲突横幅与 Dialog 内「取消 / 用云端替换」也是自制边框钮，未复用 Dialog 体系里常见的 `Button`。

**不做** viewport 平移缩放算法、命中测试、框选/拖动、CAS/自动保存、文档模型——migration-plan 写明「属性/工具可重排，viewport 坐标/命中测试/CAS/拖动不改」。

代码锚点（实盘）：

- `apps/web/components/canvas/canvas-workspace.tsx`：顶栏 `canvas-tool-btn`、横幅 `canvas-banner-btn`、添加面板 topbar、缩放 `.canvas-zoom`、云端 Dialog 内原生 button。
- `apps/web/components/canvas/canvas-property-bar.tsx`：大量 `canvas-prop-btn` / `canvas-prop-danger` / `canvas-seg`；多选删除与空选提示。
- `apps/web/app/globals.css`：约 `.canvas-tool-btn`（5755+）、`.canvas-property-bar`（6429+）、`.canvas-zoom`（6518+）——布局壳可留，按钮外观应让位给 `Button` 或缩成极薄 token 补丁。
- 共享组件：`apps/web/components/ui/button.tsx`（variant / size=icon 已含移动触控最小值）。
- 设计约束：`docs/design/migration-plan.md` 画布行；`docs/design/page-specs.md` 构思画布编辑行；`docs/idea-canvas-plan.md` § 工具栏（底部右侧缩放/100%/适合全部）。

## 目标行为

1. **顶栏动作**：撤销 / 重做 / 预览改为共享 `Button`（建议 `variant="ghost" size="icon"`）；预览在 `previewMode` 时用可见按下态（如 `aria-pressed` + `variant` 或 `className` 含 `bg-accent`），键盘 focus ring 与全站一致。
2. **左侧添加面板 topbar**：选择工具、折叠面板、展开浮动钮同样用 `Button`；选择工具在「当前无选区」时可显示 `aria-pressed={true}`（或等价「选择模式」可见态），点击行为保持 `select(null)` + `stopEdit()`，**不**引入新的指针模式状态机。
3. **缩放簇**（`.canvas-zoom`）：
   - − / + / 适合全部 → `Button` icon；
   - 「100%」重置 → `Button`（outline 或 ghost，文案可保留「100%」或改为「重置」但 **aria-label 必须仍表达重置为 100%**）；
   - 百分比读数保留 `aria-live="polite"`；可选：点击百分比等同重置 100%（若实现，须有清晰 title/aria），非必须；
   - 布局仍贴右下，壳可用 `.canvas-zoom`，不要改成挡住属性栏的新位置。
4. **属性栏动作按钮**：复制/删除/增删列/替换图片/更新快照/移入区块等 **动作型** `canvas-prop-btn` 改为 `Button`（默认 outline/secondary；删除类用 `variant="destructive"` 或 outline+destructive 文字，与全站危险操作习惯一致——若需确认框则沿用现有 Dialog，不要 silent 删改语义）。分段控件 `.canvas-seg`（字号档/对齐等）可保留 compact 外观，但应用 token 与 `focus-visible:ring`，或改成 `Button size="sm"` + `aria-pressed`；色板 swatch 可保持现状。
5. **空选 / 多选条**：空选提示可保留文案；多选「删除选中模块」用 destructive/`Button`。
6. **横幅与云端 Dialog**：草稿/冲突 banner 按钮与 Dialog 取消/替换改为 `Button`（主操作 `default`，次要 `outline`/`ghost`）。保留现有 `data-testid`（`canvas-draft-banner` / `canvas-conflict-banner` / `canvas-save-status` / `canvas-shell` / `canvas-image-input`）。
7. **CSS**：删除或收缩已无引用的 `.canvas-tool-btn` / `.canvas-banner-btn` / `.canvas-prop-btn` 外观规则（布局容器 `.canvas-property-bar` / `.canvas-zoom` / `.canvas-add-panel*` 保留）。不要为按钮再引入新 UI 库。
8. **不改**：`canvas-viewport` / `use-canvas-pointer` / `canvas-hit-test` / store / commands / 模型 JSON / autosave CAS / 手机只读门控逻辑（只读时仍隐藏可编辑 chrome）；e2e 依赖的文案与 testid。

## 建议改动文件

- 必改：`apps/web/components/canvas/canvas-workspace.tsx`
- 必改：`apps/web/components/canvas/canvas-property-bar.tsx`
- 必改：`apps/web/app/globals.css`（清理/收窄画布按钮类，保留面板定位）
- 可选测试：若便于断言，可给属性栏空选/多选删除或顶栏预览 `aria-pressed` 加轻量组件测；**不要**为测而重型 mock 整个 workspace。既有 `canvas-store.test.ts` 等必须继续绿。

## 验收标准

- [ ] 桌面打开画布编辑页：顶栏 / 缩放 / 属性栏动作 / 横幅（可用 mock 触发草稿或看冲突 UI 结构）按钮均为共享 `Button` 或同等 focus-visible 环，视觉与笔记/侧栏密度接近。
- [ ] 预览切换：`aria-pressed` 与可见按下态正确；Esc 退出预览等既有行为不回归。
- [ ] 缩放 −/+ / 100% / 适合全部仍改变 viewport.zoom（及 fit 逻辑），百分比 live region 仍更新。
- [ ] 属性栏删除/主操作可辨识；多选删除仍调用既有 `deleteBlock` 事务路径。
- [ ] 手机只读：仍不显示可编辑把手/属性编辑（沿用 `interactive`/`narrow` 门控），不因 Button 最小触控尺寸撑破只读预览布局。
- [ ] `tsc` / `lint` / `vitest run` 本地全绿。
- [ ] 开 PR，CI 五项（verify / db-test / e2e-test / sw-e2e / collab-e2e）全绿后 squash 合并。

## 约束（硬）

- 只用现有 design tokens / 共享 `Button`（及已有 Dialog）；不引入新 UI 库。
- **不改** viewport 坐标变换、命中测试、框选/拖动指针状态机、CAS/revision、文档 JSON、blockId、ydoc、角色 RPC。
- 不在画布祖先加 `transform` / `contain`（避免浮层与拖拽坐标偏移）。
- 保持 e2e / 单测选择器与关键文案（返回画布列表、新建构思画布在列表页等无关本 PR）。
- **不做**：小地图、吸附参考线、新连线工具、重做添加面板信息架构、API/加载诚实性、笔记编辑器。
- 不 force push、不直推 master；不杀 3000/3200；不覆盖 clone。
- `PROGRESS.md` 仅本地；开 PR 后不推纯文档提交。额度约 3% 写本目录 `HANDOFF.md`。

## 推荐分支

`fix/canvas-chrome-toolbar-unity`
