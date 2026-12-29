# 任务：构思画布——链接卡与视频嵌入（canvas-link-card-embed-2026-10-20）

方向：功能缺口（Kode 2026-10-19：笔记 / **构思画布** / 日历；要用户能明显感受到）。上一合并任务为笔记页头图标封面（PR #494 → `0ef5b21`）。画布近期已做列表缩略图（#492）、添加到画布（#489）、自由缩放把手、对齐图层、大纲复制适合、剪贴板右键、触屏小地图等——**不要重做**。

`docs/idea-canvas-plan.md` 首版后增量明确列出：**笔记/稍后读引用、视频、链接卡、形状和连线**。引用卡片（materialCard）已有；本任务交付 **链接卡 + 视频嵌入**，复用现有 `/api/oembed`（笔记编辑器 `extensions/embed.tsx` 已在用），不引入新 UI/嵌入库。

## 现状问题（已查代码）
- 添加面板只有标题/正文/图片/列表/分隔线/行动按钮；粘贴只处理图片文件与画布内剪贴板文本→自由文本，**粘贴 https URL 不会变成卡片或视频**。
- 行动按钮（`type: "button"`）只是纯链接文案钮，没有封面/标题/描述预览，也没有 iframe 视频。
- `apps/web/lib/oembed` + `POST /api/oembed` 已能解析白名单 provider（YouTube/Bilibili 等 → `kind: "embed"`）或 OG 回退（`kind: "link-card"`），画布未消费。
- 笔记侧 `components/editor/extensions/embed.tsx` 已有安全沙箱约定（srcDoc **禁止** `allow-same-origin`）与加载/失败/重试 UI，画布应对齐语义，但用画布块模型渲染，**不要**把 TipTap Embed 节点塞进画布。

## 目标行为
### A. 文档模型：新块类型 `embed`
在 `apps/web/lib/canvas/model.ts` 增加 `CanvasEmbedBlock`（名称可微调，PROGRESS 写清），建议字段：
- `type: "embed"`
- `url: string`（必填，仅 http/https）
- `kind: "embed" | "link-card"`（解析结果；未解析完可用 `"link-card"` 占位）
- `title: string`、`description?: string`、`siteName?: string`、`provider?: string`
- `cover?: string | null`（封面图 URL；可空）
- `html?: string`（仅 `kind==="embed"` 时白名单 iframe 片段；link-card 为空）
- `sandbox?: string`（持久化可选；**渲染时必须再剔除 allow-same-origin**，与笔记一致）
- `style?: CanvasBlockStyle`（对齐等，与 button/divider 同级即可）
- `status?: "ready" | "loading" | "error"`（可选；若不想进文档，可用组件本地态 + url 变更触发解析，PROGRESS 说明）

`createEmbedBlock(...)` 工厂；`CanvasBlock` 联合类型纳入；`validation.ts` 校验 url 协议、字符串长度上限、未知 kind 报错；**不** bump `CANVAS_SCHEMA_VERSION`（仍为 2，只扩展已知块）。备份/附件扫描：若 cover 是 http(s) 外链则**不要**当本地附件打包（与外链图片策略一致）；PROGRESS 写明扫描结论。自由元素：本任务 **仅版面内块**（不进 `CanvasFreeItemBlock`），避免布局高度未测全；若粘贴落在画布空白且无列目标，按现有「文本转自由」之外的规则：优先插入统一目标列，否则 toast「请先选中页面/区块再粘贴链接」。

### B. 解析与插入
1. 添加面板「添加」组新增一项：**链接 / 视频**（lucide `Link2` 或 `Film`，文案「链接 / 视频」，hint 说明可贴 URL）。点击后：
   - 用现有 `showPrompt` / 小型 Dialog / 属性栏输入皆可（优先复用 `components/ui/prompt-dialog` 或已有 Input+Dialog），收集 URL；
   - 调用统一 `insertEmbedFromUrl(url)`：先按插入规则落一块（loading 占位：标题=主机名或「正在解析…」），再 `POST /api/oembed`；成功则一次 `apply` 更新块字段（或合并为「插入并解析」两个可撤销步亦可，PROGRESS 写清）；失败就地错误态 +「重试」+ 可改 URL，**不删块**。
2. **粘贴**：在现有 window `paste` 处理中，无图片文件时，若 `text/plain` trim 后是**单行** `http(s)://...` URL（可复用 `extractFirstUrl` 或严格整段匹配），则 `preventDefault` 并走 `insertEmbedFromUrl`；画布内结构化剪贴板优先于 URL 检测；文本编辑中（块内 textarea / 输入框）保持原生粘贴。
3. mock：`lib/mock` 若需拦 `/api/oembed`，给稳定假数据（一个 link-card、一个 embed），保证本地/CI 不依赖外网。

### C. 渲染与交互
1. **link-card**：卡片布局——可选封面（cover，失败隐藏）、标题、描述（两行截断）、站点名/主机 + 外链图标；编辑态单击=选中，双击或「打开」按钮新标签打开 url；预览态整卡可点打开。用现有 token（`--card`/`--border`/`--muted-foreground`），圆角 `--radius-*`，可 squircle。
2. **embed（视频等）**：16:9（或按 html 内高宽）容器内 **sandbox iframe**（srcDoc=html，sandbox 强制安全）；编辑态点击选中不抢交互（可加透明遮罩，双击或属性栏「在新标签打开」）；预览态允许互动。加载中骨架；error 态文案 + 重试。
3. 属性栏选中 embed 时：URL（可改，改后重新解析）、标题/描述（可本地改快照，不回写远端）、「重新解析」「打开链接」「删除」；危险操作用 `Button variant="destructive"` 习惯。
4. 布局测量：`layout.ts` / `text-measurer` 为 embed 提供稳定高度（link-card 约按封面有无给最小高；embed 按宽度×9/16），避免选中时跳动。

### D. 安全与约束
- iframe sandbox **禁止** `allow-same-origin`（与笔记 Embed / providers 注释一致）。
- 仅 http/https；非法 URL 不插入并 toast。
- 不改 CAS/revision/保存队列/blockId 规则；不在画布祖先加 transform/contain；不加 migration/RLS；不引入新 UI 库或 oembed 库。
- 保持现有 e2e 选择器；手机只读仍隐藏添加/编辑 chrome，embed 预览可打开链接。
- 一个 PR 做完；形状/连线 **不做**（留给后续任务）。

## 涉及文件（预估）
- `apps/web/lib/canvas/model.ts`、`validation.ts` (+test)、`commands.ts`（若需 insert 辅助）、`layout.ts`（测高）
- `apps/web/components/canvas/canvas-block.tsx`（新 `CanvasEmbedBlockView`）、`canvas-add-panel.tsx`、`canvas-property-bar.tsx`、`canvas-workspace.tsx`、`canvas-viewport.tsx`（paste）
- 可选抽 `lib/canvas/embed-insert.ts` 或 `components/canvas/canvas-embed-block.tsx`
- `apps/web/app/globals.css`（`.canvas-block-embed` / `.canvas-link-card` 少量）
- mock oembed（若缺）
- 单测：校验、createEmbedBlock、insert/paste URL 分支、sandbox 剔除；组件测：loading/error/重试、预览打开

## 验收标准
1. 添加面板可插入链接/视频；粘贴单个 https URL 生成 embed 块并解析为卡片或视频。
2. YouTube/Bilibili（oembed 白名单）显示可播嵌入（预览态）；普通 URL 显示链接卡（封面可缺省）。
3. 解析失败可重试、可改 URL；⌘Z 可撤销插入/更新；刷新后快照字段仍在。
4. sandbox 无 allow-same-origin；只读/预览行为正确。
5. 本地 `npx tsc --noEmit`、`npm run lint`、`npx vitest run` 全过；CI 五项全绿后 squash 合并。
6. PR 描述先写用户能感受到的变化，再写技术细节。
