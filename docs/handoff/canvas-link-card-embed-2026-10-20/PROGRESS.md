# 执行进度

- 基线：master `0ef5b21`（#494 笔记页头）已确认；分支 `feat/canvas-link-card-embed`。
- 任务：canvas-link-card-embed-2026-10-20（链接卡 + 视频嵌入，复用 /api/oembed）。
- 模型：ZCode 主会话 GLM-5.3。

## ✅ 完成报告（2026-10-20）

### 用户能感受到的变化
- **粘贴链接变卡片**：画布里 ⌘V / 右键粘贴单行网址，不再落成纯文本，而是一张带封面、标题、两行描述、站点行的链接卡；预览/只读态整卡点击新标签打开原文。
- **视频直接可播**：粘贴 YouTube / Bilibili / Vimeo 等链接生成 16:9 嵌入播放器；编辑态点击只选中（透明遮罩防误触）、双击打开原链接，预览态可互动播放。
- **添加面板新增「链接 / 视频」**：prompt 输入 URL 插入。
- **失败不丢块**：解析失败就地「解析失败 + 重试」；属性栏可改 URL / 标题 / 描述，「重新解析」（Enter 亦可）/「打开链接」；标题描述是本地快照不回写远端。
- **撤销直觉一致**：⌘Z 一步撤销插入（解析完成 skipHistory）；「重新解析」独立可撤销。

### 交付
- PR **#495**，squash 合并提交 **`423d8df`**（master），分支已删，本地已切回 master 拉平。
- CI 五项全绿：verify / db-test / e2e-test / sw-e2e / collab-e2e（本地 tsc、lint 0 警告、vitest 3285+ 全过，画布族 e2e 本地全过，390/1440 截图自查通过）。

### 改动文件（22 个，+1663/−12）
- 模型/校验/命令：`lib/canvas/model.ts`（CanvasEmbedBlock + createEmbedBlock + stripEmbedSandbox 等）、`validation.ts`、`commands.ts`（updateEmbedBlock）、`layout.ts`（embed 16:9 / link-card 104 测高）
- 插入编排（新）：`lib/canvas/embed-insert.ts`（matchSingleUrlText / normalizeEmbedUrl / predictEmbedKind / startEmbedInsert / resolveEmbedBlock / fetchOEmbed）
- 入口接线：`canvas-add-panel.tsx`（链接 / 视频项）、`canvas-workspace.tsx`（prompt 流 + runEmbedInsert + ref 桥接）、`canvas-viewport.tsx`（onInsertEmbed 透传）、`canvas-clipboard-actions.ts`（commitCanvasPaste 统一 URL 分支）
- 渲染/属性：`canvas-block.tsx`（CanvasEmbedBlockView）、`canvas-board.tsx`（分发）、`canvas-property-bar.tsx`（embed 面板）、`app/globals.css`（.canvas-embed-* / .canvas-link-card-*）
- 收尾：`clipboard.ts` / `list-summary.ts`（embed 标题参与导出与摘要）、`lib/mock/api-shim.ts`（POST /api/oembed 稳定假数据，不出网）

### 测试数
- 新增单测：validation 4、embed-block（模型辅助+命令）7、embed-insert 8、layout 1
- 新增组件测：canvas-embed-block.test.tsx 7（sandbox 剔除 / 预览整卡链接 / 点击选中 / loading 自愈 / error 重试 / 只读不自愈 / 封面失败隐藏）
- 新增 e2e：3（URL 粘贴+⌘Z、Bilibili sandbox、面板 prompt+属性栏改名）；全量 3287（含 skip）通过

### 关键决策回顾
- `status` 持久化进文档 + 视图挂载自愈（只在 mount 触发一次，in-flight Set 去重）；占位 kind 用 `matchProvider` 纯函数预判，占位即最终高度。
- 解析完成 apply skipHistory（同「图片上传完成」语义）；「重新解析」用 historyLabel 把 loading 置位作为历史锚点，撤销回到旧快照。
- URL 粘贴检测统一在 `commitCanvasPaste`：键盘与右键共用，画布内结构化剪贴板优先不变；`runEmbedInsert` 经 `embedInsertRef` 桥接避免 workspace 内 TDZ。
- embed 的 cover/url 为外链 → 备份扫描归 external_urls 不打包本地附件（`attachment-package.ts` 无需改）；schemaVersion 保持 2，无迁移/RLS 改动。

### 遗留问题
- 无阻塞遗留。形状 / 连线按任务要求未做（后续任务）。
- 小注意：属性栏「链接」输入框允许中间非法态（与按钮 href 一致）；非法 URL 时「重新解析」置灰、保存闸门（validation）兜底。
- mock oembed 的 iframe 指向假域名 `mock.embed.example`，mock 模式下嵌入区域显示为空容器（预期；真实后端加载真实播放器）。
