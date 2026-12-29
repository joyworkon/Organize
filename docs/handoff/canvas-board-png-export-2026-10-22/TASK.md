# 构思画布：导出当前页面为 PNG

方向：功能 / 用户体验（构思画布）。一个 PR 做完。轮次：画布（上一任务 notes-synced-block-unlink-copy #515 → master `609c26e`）。

## 现状问题（已在 master `609c26e` 勘察确认）

规格 `docs/idea-canvas-plan.md` §5 / §7 写明：首版后的**第一个增量**是「模板与 PNG/PDF 导出」；使用说明 `docs/idea-canvas-usage.md`「已知边界」仍写「PNG/PDF 导出……规格明确后置，界面无占位按钮」。模板四项与预览按页演示（#504）已有，**仍不能把构思成果导出成图片带走/分享**。

近期已交付且不要重做：#513 自由形状、#510 便签、#507 大纲排序、#504 预览翻页、#501 转自由定位、#498 连接线、#495 链接卡、对齐/分布/层级/缩放/吸附/剪贴板/小地图/触屏。

代码缺口：

1. 顶栏只有撤销/重做/预览；页面属性栏 / 大纲 / 版面把手只有复制/删除/适合，**无任何导出入口**。
2. 列表缩略图（`list-summary`）是抽象 SVG 色块，不是真实内容位图，不能当导出用。
3. 仓库无 `html-to-image` / `html2canvas` 等截图依赖；计划要求导出前明确：**导出对象、字体/图片就绪、跨域图片、自由元素归属**——不要先放不可用按钮。

## 目标行为（用户能感受到的）

### A. 导出对象：当前选中的「页面」（board）

1. 用户选中某一页面（点版面、大纲页、或属性栏已是「页面」）后，可一键 **导出为 PNG**。
2. 导出矩形 = 该 board 的世界坐标包围盒（`x/y/width/height`，含圆角背景）。
3. **自由元素归属（规格 §3.5）**：凡与该页面矩形**相交**（含压边）的 `freeItems` 一并纳入导出；完全在页面外的自由元素不导出。
4. **连接线**：仅当 `from` 与 `to` 两端自由元素都纳入时才画进导出；其它连接线省略。
5. 不导出：选区框、缩放/移动手柄、连接端口、对齐参考线、小地图、添加/属性面板、顶栏、版面拖动手把/复制删除钮等编辑 chrome。
6. 文件名：`{画布标题}-{页面名或未命名页面}.png`（去掉非法文件名字符）；下载到浏览器默认下载目录。

### B. 入口（三处，语义一致）

1. **页面属性栏**：主按钮「导出 PNG」（`aria-label="导出页面为 PNG"`），图标用 `@/components/icons` 的 `Download`（禁止手写 SVG；不要新引 lucide 若本文件已用 icons 包则保持一致）。
2. **大纲面板**对应页面行：在「适合 / 复制 / 删除」旁加同语义按钮（窄屏可用 icon-only + title）。
3. **版面选中时的把手区**（`canvas-board-handle`）：可选加一枚导出钮（与复制并列）；若空间紧，属性栏+大纲两处即可，把手为加分。

只读 / 预览模式：**仍允许导出**（只读用户也要能带走画面）；禁用编辑无关。无选中页面时：属性栏不出现该按钮；若从顶栏做全局入口则需先提示「请先选中一个页面」（本任务**不**做「导出整幅画布/当前视口」——留给后续，避免范围膨胀）。

### C. 就绪与失败反馈

1. 等 `organize:fonts-ready` / `data-fonts-ready`（与现有画布重测同一信号）后再光栅化，避免字体未加载导致文字回落。
2. 导出范围内图片：尽量等 `<img>` `complete`（含自由图片与版面内图片）；跨域/失败图保留占位，不因单张图卡死整次导出（超时建议 ≤ 3s 后继续）。
3. 进行中：按钮 `disabled` + 文案/title「正在导出…」，避免连点。
4. 成功：可轻量 toast「已导出 PNG」（非必须打断）；失败：destructive toast，说明原因（无页面 / 画布为空 / 光栅化失败），**绝不**留下灰按钮假装能用。

### D. 画质

- 导出分辨率：按页面 CSS 像素 × `devicePixelRatio` 上限夹在 1–2（或固定 2x），避免超大 PNG。
- 背景：用页面自身背景色（token / `--cv-bg-*`）；透明棋盘不要。
- 浅色/暗色主题：按**当前主题**导出（用户在暗色下导出就是暗色稿）。

## 实现建议（可微调，须可测）

### 纯函数（便于单测）

新建例如 `apps/web/lib/canvas/board-export.ts`：

```ts
/** 计算某页面的导出成员：board 本身 + 相交 freeItems + 两端都在集合内的 connectors */
export function membersForBoardExport(doc, scene, boardId): {
  boardId: string;
  bounds: { x: number; y: number; width: number; height: number };
  freeItemIds: string[];
  connectorIds: string[];
} | null;

export function exportFileName(canvasTitle: string, boardName: string): string;
```

相交判定用现有 scene 几何（board 盒 + `freeItemHeight`/`scene.freeItems`），与 minimap/fit 一致，不要猜固定高。

### 光栅化策略（优先零新依赖）

1. **优先**：离屏克隆 / 临时挂载导出层——只含目标 board DOM（`[data-board-id]`）与纳入的自由元素/连接线，世界坐标平移使 `bounds` 左上角对齐导出画布原点；再用 **SVG `foreignObject` + `canvas.drawImage` + `toBlob('image/png')`** 触发 `<a download>`。
2. 内联关键 CSS 变量（`--background`、`--foreground`、`--cv-*` 等）到离屏根，避免外部样式表进不了 foreignObject。
3. 若该路径在本机 Chromium e2e 中反复因 CORS/样式翻车：允许引入**一个**轻量依赖 `html-to-image`（须在 PROGRESS 写明原因与体积），禁止再叠 html2canvas/puppeteer 等重方案。
4. **不要**给画布/编辑器祖先加 `transform`/`contain`；导出离屏节点可放在 `position:fixed; left:-10000px` 的门户，用完移除。
5. 不改 `schemaVersion`、不改 document JSON、revision、CAS、保存队列、角色 RPC、ydoc 顺序——导出是只读副作用。

### 建议改动面

- `apps/web/lib/canvas/board-export.ts`（+ 单测）
- `apps/web/components/canvas/canvas-board-export.ts`（或 hook）：编排字体/图片等待、调用光栅化、download、toast
- `canvas-property-bar.tsx`、`canvas-outline-panel.tsx`、（可选）`canvas-board.tsx` 把手
- `apps/web/app/globals.css` 仅当导出离屏根需要极少量 class
- e2e：`apps/web/e2e/canvas-board-export.spec.ts`（mock 下载：拦截或 spy `URL.createObjectURL` / `<a download>`；断言选中页面后点击导出触发一次 download；可截 1440 属性栏按钮可见）

## 界面约束

- 只用现有设计 token、共享 `Button`、`@/components/icons`
- 不在画布祖先加 `transform`/`contain`
- 保持现有 e2e 选择器；新按钮稳定 `aria-label="导出页面为 PNG"`
- 不做：PDF/SVG/PPTX、导出整幅画布、导出当前视口、批量多页 zip、云端上传分享链接、真正 Fullscreen API、新块类型、旋转/锁定/描边（其它候选任务）

## 验收标准

1. 选中有内容的页面 → 点「导出 PNG」→ 浏览器下载一张 PNG，画面含该页模块文字/图片背景，且含压在页面上的自由便签/形状/文本；页面外的自由元素不出现。
2. 两自由元素都在页内且有连接线 → PNG 中可见该线；一端在页外 → 线不出现。
3. 导出过程中无选区手柄/加号/属性面板等 chrome；字体与主题与当前编辑外观基本一致（允许抗锯齿细微差）。
4. 无选中页面时属性栏无误导入口；失败有中文 toast；只读/预览仍可导出。
5. 纯函数单测覆盖相交归属、连接线过滤、文件名清洗；至少 1 条 e2e。
6. 本地 `npx tsc --noEmit`、lint（零警告）、相关 vitest 全过；CI 五项（verify、db-test、e2e-test、sw-e2e、collab-e2e）全绿后 squash 合并。

## 基线

- master：`609c26ebacd9c06a9c0ba3f726a87a9d52d3d369`（#515）
- 分支名：`feat/canvas-board-png-export`
