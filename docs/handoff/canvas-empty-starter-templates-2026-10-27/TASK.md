# 构思画布：空白画布「快速开始」起步模板

方向：功能 / 用户体验（构思画布）。一个 PR 做完。轮次：画布（上一任务 notes-empty-page-starter-templates #526 → master `b217265`）。

## 现状问题
新建的构思画布是一张空白页，用户每次做头脑风暴、流程梳理、看板、SWOT 都要自己一个个添加页面和便签、形状。笔记已有「快速开始」起步模板（#526），画布没有对应能力。

画布已有：便签（#510）、矩形椭圆（#513）、连接线、画笔（#524）、锁定（#521）、查找（#519）、PNG 导出（#516）、多页与大纲。**不要重做这些。**

## 目标行为（用户可感）
1. 打开一张**完全空白**（没有任何页面内容/自由元素）且当前用户**可编辑**的画布时，在画布中央显示一块轻量「快速开始」面板：空白画布（关闭面板直接开始）、头脑风暴、流程图、看板（待办/进行中/完成）、SWOT 分析、项目计划（至少 5 个内容模板）。每项有图标 + 名称 + 一行说明，只用现有 token 与共享组件（参考 DESIGN.md、docs/ui-change-guide.md、docs/idea-canvas-usage.md）。
2. 点击模板：一次性插入该模板结构（用现有便签、形状、文字、连接线、页面/区块等能力搭出布局，自由元素位置合理、不重叠），作为**一个可撤销事务**（⌘Z 一步撤回回到空白并重新出现面板），插入后自动适合视口（复用现有 fitSelection / fit 逻辑）。
3. 用户开始做任何编辑（添加元素、画笔、粘贴）后面板立即消失；画布重新变空时可再次出现。
4. 键盘可达：Tab/方向键移动，Enter 选择，Esc 关闭（本次打开会话不再显示）；合理 aria。
5. 预览模式、只读/查看者、协作握手未完成时**不显示**。
6. 手机宽度下单列/两列不溢出；明/暗主题正常。
7. 模板内容为纯文档数据，走现有 commands（如 createFreeSticky / createFreeShape / connector 命令），通过 store 的普通事务 apply，不新增 schemaVersion，不改文档 schema。

## 建议改动面
- 新增 `apps/web/lib/canvas/starter-templates.ts`（纯函数：按模板 id 产出要执行的命令序列/文档片段，可单测，坐标为世界坐标，以原点或当前视口中心为基准）+ 单测。
- 新增 `apps/web/components/canvas/canvas-starter-templates.tsx`（面板 UI）。
- `canvas-workspace.tsx` / `canvas-viewport.tsx`：判断空白、可编辑、非预览后渲染面板；插入走现有 store action，一次事务。
- 测试：`starter-templates.test.ts`、面板组件测试、e2e `canvas-starter-templates.spec.ts`（新建画布→见面板→选头脑风暴→元素出现且面板消失→⌘Z 回到空白面板重现→Esc 关闭；预览模式不显示）。

## 约束
- 不改 blockId 生成策略、document JSON schema、revision/CAS/保存队列/角色 RPC/ydoc 保存顺序；不在画布/编辑器祖先加 `transform`/`contain`；保持现有 e2e 选择器（如需改测试同步改）。
- 只用现有设计 token、共享 Button/SwatchRow、`@/components/icons`（禁止手写 SVG、禁止直接引 lucide）。
- 先读 AGENTS.md、DESIGN.md、docs/ui-change-guide.md、docs/idea-canvas-usage.md、docs/idea-canvas-plan.md。

## 验收标准
- 上述 1–7 满足；tsc / lint（零警告）/ 全量 vitest 过；新增及相关画布 e2e 过。
- CI 五项（verify、db-test、e2e-test、sw-e2e、collab-e2e）全绿后 squash 合并。
