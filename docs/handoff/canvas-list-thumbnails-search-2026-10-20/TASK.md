# 任务：构思画布列表页整体改版——内容缩略图、摘要、搜索/排序、统一操作菜单（2026-10-20）

## 现状问题（已查代码）
- `apps/web/app/(main)/canvas/page.tsx` 的列表卡片只有「标题 + 修改时间」两行文字和三个散按钮（重命名文字按钮、复制图标、删除图标），用户无法凭外观认出是哪张画布。
- `docs/design/page-specs.md` 构思画布列表行要求：「D 近期画布行或**有真实内容的缩略图**；M 单列」——目前没有缩略图。
- 列表没有搜索、没有排序切换；画布多了只能肉眼翻。
- `GET /api/canvases`（`apps/web/app/api/canvases/route.ts`）刻意只 select 元数据，不拉大 JSON；`lib/canvas/repository.ts` 的 `CanvasListItem` 只有 id/title/created_at/updated_at。
- 删除直接移入垃圾箱，toast 没有「撤销」。
- 画布编辑器里已有小地图逻辑 `lib/canvas/minimap.ts`（contentBounds / minimapShapes / layoutMinimap）可复用来画缩略图形状。

## 目标行为
A. **内容缩略图**：每张卡片上方有一块固定比例（约 16:10）的缩略图，用画布真实内容画出：版面（board/page）矩形、版块/区域、自由文本/图片项的简化形状（复用 minimap 的形状计算思路，SVG 或纯 div 绘制，不截图、不引新库）。图片可显示为带图标的占位色块（不要在列表里加载原图）。空画布显示柔和的空占位（"空白画布"）。
B. **卡片摘要**：标题下显示「N 个版面 · 约 M 个块」和第一段非空文本摘要（单行截断），以及相对修改时间（沿用现有 timeLabel）。
C. **数据**：列表 API 增加一个**紧凑摘要字段**（例如 `summary: { pages, blocks, excerpt, shapes: [...] }`，shapes 归一化坐标且限量，如 ≤40 个，excerpt ≤80 字），在服务端由 content 计算，**不要把整份 content 发给客户端**；`lib/mock/api-shim.ts` 的 mock 响应同步加字段并保持形状一致。旧客户端/缺字段时卡片优雅降级（无缩略图占位）。不改 canvas 表结构、不加 migration、不改 document JSON。
D. **搜索与排序**：列表顶部加搜索框（按标题和摘要文本过滤，即时生效，无结果有空态和「清除搜索」）和排序切换（最近修改 / 最近创建 / 标题），排序选择记在 localStorage。
E. **统一操作**：把三个散按钮收进卡片右上角「…」菜单（用项目现有 DropdownMenu/菜单共享组件，与笔记/其它列表同款），含「打开 / 重命名 / 创建副本 / 移入垃圾箱」；整张卡片可点击打开，键盘 Enter 可打开，焦点环用现有 token。删除成功的 toast 带「撤销」（调用现有恢复接口；若垃圾箱恢复接口不便在此调用，写清原因并退而保留现状）。
F. 手机（390 宽）单列，缩略图不溢出；桌面 2/3 列网格保持。加载中显示与卡片同尺寸的骨架，而不是单行「加载中…」。

## 涉及文件（预期）
- `apps/web/app/(main)/canvas/page.tsx`（可拆出 `components/canvas/canvas-list-card.tsx`、`canvas-list-thumbnail.tsx`）
- `apps/web/app/api/canvases/route.ts`、`apps/web/lib/canvas/repository.ts`、`apps/web/lib/mock/api-shim.ts`
- 新增 `apps/web/lib/canvas/list-summary.ts`（纯函数：content → summary）+ 单测
- 相关样式（`globals.css` 中 `.canvas-list-*`），只用现有设计 token
- 现有画布列表 e2e/单测若依赖按钮选择器，同步更新

## 验收标准
- 列表卡片显示真实内容缩略图与摘要；空画布、只有图片、只有自由项的画布都有合理显示。
- 搜索、排序、「…」菜单、撤销删除可用；加载失败/空库/无搜索结果三种状态区分清楚（保持现有加载失败诚实提示）。
- `list-summary` 单测覆盖：空文档、多版面、自由项、图片、超量截断、excerpt 截断；页面组件测试覆盖搜索/排序/菜单。
- 本地 tsc / lint / vitest 全过；390 与 1440 宽截图自查。
- PR 描述先写用户能感受到的变化，再写技术细节和视觉变化；CI 五项全绿后 squash 合并。
