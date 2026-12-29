# canvas-add-to-canvas-flow-2026-10-20：「添加到画布」流程整体打磨

方向：构思画布 · 添加到画布流程（2026-10-19 Kode 指定：功能 / 界面统一 / 用户体验，重点笔记、画布、日历）。

## 现状问题（已粗勘，执行者须自行复核）
- 入口：`apps/web/components/library/add-to-canvas-dialog.tsx`（415 行），调用方 `components/library/memos-view.tsx` 等资料库视图。流程：选画布（或新建）→ 选页面 → 选区块（或追加新区块）→ `appendMaterialCardToRegion` 一次 PATCH。
- 三个选择器都是**原生 `<select>`**，与应用内其他下拉（`components/ui/select.tsx`、`command.tsx`、`popover.tsx`）视觉不统一；画布多时没有搜索，也看不出哪个是最近用的。
- 每次打开都从默认（新建画布 / 第一个页面 / 追加新区块）开始，不记得上次添加到哪里，连续整理资料要反复选三次。
- 用户看不到「最终会放到哪」：没有「画布 › 页面 › 区块末尾」这类目标摘要；同一资料重复添加到同一画布也没有任何提示。
- 成功 toast 里的「打开画布查看 →」只打开画布，不定位到刚插入的卡片；在大画布里还得自己找。
- 画布内部的 `components/canvas/canvas-material-panel.tsx` 也能插入资料卡片，两边的文案/状态需要保持一致。

## 目标行为
A. **统一选择器**：三个原生 select 换成现有共享组件（`Select` 或 `Popover`+`Command` 组合，只用现有组件和设计 token，不引入新库）。画布选择器：按最近更新排序、显示相对更新时间，画布 >6 个时可输入搜索；「新建画布」作为显式选项保留。页面/区块选择器同风格，加载中/加载失败/重试的现有诚实状态必须保留（现有测试覆盖的 `CANVAS_LIST_LOAD_ERROR_MESSAGE` / `CANVAS_BOARDS_LOAD_ERROR_MESSAGE` 行内提示与重试不能丢）。
B. **记住上次目标**：成功添加后把 {canvasId, boardId, regionId} 记到 localStorage（按用户/工作区区分的 key，若无现成作用域就只按 canvasId 有效性校验）；下次打开时若该画布/页面/区块仍存在就预选，不存在则静默回退默认。离线/加载失败时不报错。
C. **目标摘要 + 重复提示**：提交按钮上方一行显示「将添加到：<画布名> › <页面名> › <区块名 或 新区块> 末尾」。若所选画布里已存在 sourceRef 指向同一资料（kind+id 相同）的卡片，显示温和提示「此画布已有这条资料的卡片」并仍允许添加（不阻断）。只用已加载的画布数据判断，不新增请求。
D. **成功后直达**：toast 的「打开画布查看」链接带上刚插入卡片的 blockId（如 `/canvas/<id>?focus=<blockId>`）；画布页（`app/(main)/canvas/[id]/page.tsx` → `canvas-workspace.tsx`）读到该参数后，在文档加载完选中该块并用现有 `zoomToFitBounds` / fit-selection 逻辑把它移到视口中（不改变缩放上限），之后用 `router.replace` 去掉参数，避免刷新重复定位。块不存在时静默忽略。
E. **键盘与手机**：对话框内 Enter（非输入法组合中）提交、Esc 关闭；390px 宽下选择器不溢出、按钮可点（沿用现有 Dialog 的手机样式，不另造底部弹层）。
F. 与 `canvas-material-panel.tsx` 的成功/失败文案对齐（同一件事用同一句话）。

## 可能改的文件
- `apps/web/components/library/add-to-canvas-dialog.tsx`（主体）
- 可抽纯函数：如 `apps/web/lib/canvas/add-target-memory.ts`（读写/校验上次目标）、`lib/canvas/material-duplicate.ts`（同源卡片检测）
- `apps/web/components/canvas/canvas-workspace.tsx` 或 `app/(main)/canvas/[id]/page.tsx`（focus 参数）
- `apps/web/components/canvas/canvas-material-panel.tsx`（文案对齐，若需）
- 对应单测/组件测试；`docs/ui-change-guide.md` 若有画布/资料库责任映射则补一行

## 约束
- 不改 canvas 文档 JSON 结构（`CanvasDoc`/`CanvasMaterialCardBlock`/`sourceRef` 字段）、schemaVersion、revision/CAS、PATCH 冲突 409 的如实报错；仍是一次 PATCH 事务。
- 不在画布/编辑器祖先加 transform/contain；不改 viewport 坐标换算与命中测试。
- 只用现有设计 token 和共享组件，不加新依赖。保持现有 e2e 选择器（必要时同步改测试）。

## 验收标准
- 三个选择器视觉与应用其他下拉一致，画布多时可搜索；加载失败行内提示 + 重试仍在。
- 第二次打开对话框自动预选上次的画布/页面/区块；目标被删除时回退默认无报错。
- 目标摘要正确；重复资料提示出现但不阻断。
- 点 toast 链接进入画布后，新卡片被选中并出现在视口中，URL 参数随后消失。
- `npx tsc --noEmit`、`npm run lint`、`npx vitest run` 全过；新增覆盖 B/C/D 的单测或组件测试（D 至少有纯逻辑或组件测试，能跑通的话加一条 Playwright）。
- PR 描述先写用户能感受到的变化，再写技术细节与视觉变化（390/1440 截图本地复核即可，不提交）。
