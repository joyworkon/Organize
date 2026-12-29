# 笔记：空行粘贴 URL 即生成嵌入/链接卡片（notes-paste-url-embed-2026-10-22）

方向：功能 / 用户体验（笔记）。一个 PR 做完。轮次：笔记（上一任务 calendar-quick-create-multiday-allday #508 → `3377d417`）。

## 现状问题（已在 master `3377d41` 勘察确认）

用户在笔记正文空段落里粘贴一个 YouTube / 文章 / 地图链接时，期望像 Notion 一样立刻出现**富预览**（视频 iframe 或 OG 链接卡片）。实际只变成一行内链接（TipTap `Link.configure({ linkOnPaste: true })`），必须再手动 `/` →「嵌入」→「编辑链接」→「解析并嵌入」才能看到预览。

仓库里能力其实齐了，只缺「粘贴 / 插入后自动解析」这一步：

1. `components/editor/extensions/embed.tsx`：已有 `embed` 块（attrs: url/title/cover/html/…），NodeView 可渲染 iframe（`kind=embed`）或 `.organize-link-card`（`kind=link-card`）。
2. `POST /api/oembed` + `lib/oembed`：已解析白名单 provider / OG 回退；mock shim 已对齐（`lib/mock/api-shim.ts`）。
3. 斜杠「嵌入」(`block-commands.ts` id `embed`)：若当前段落文本是 URL，会 `replaceBlock({ type: "embed", attrs: { url } })`，但 **EmbedView 不会在挂载时自动 `fetchEmbed`**——只显示「粘贴一个链接…」占位或空标题卡片，仍要点「编辑链接 → 解析并嵌入」。
4. `tiptap-editor.tsx` 的 `handlePaste` 只处理文件；文本 URL 完全交给 TipTap `linkOnPaste`，从不建 embed 块。
5. 画布侧已有粘贴 URL → 链接卡/视频嵌入（#495），笔记侧不对齐。

不要重做：notes-inline-page-link-picker（#506）、notes-math（#503）、page header cover/icon（#494）、multi-block toolbar、code/image toolbar、link-hover-card（#488）、canvas-link-card-embed。

## 目标行为（用户能感受到的）

1. **空段落粘贴裸 URL**（剪贴板纯文本是单一 `http(s)://…` 或可 `normalizeLinkUrl` 的域名形式，无其它文字）：
   - 删除空段，插入一个 `embed` 块，立刻显示加载态（「解析中…」），调用现有 `/api/oembed`；
   - 成功：视频/地图等显示嵌入预览；其它显示带封面/标题/站点名的链接卡片；
   - 失败：块仍保留 URL，显示可重试的错误文案（不要静默变回纯链接、不要假装成功）。
2. **有选区 / 光标在非空段落中间**粘贴 URL：保持现有行为（`linkOnPaste` 包成行内链接，或插入文本）。不要抢成 embed。
3. **斜杠「嵌入」**：
   - 段落已是单个 URL → 插入 embed 后**自动解析**（与粘贴同一条解析路径）；
   - 空段落 → 仍出现占位 +「编辑链接」对话框（现有 UX），确认后解析。
4. **已有 embed 块**若持久化了 `url` 但缺 `title`/`html`（历史半成品）：挂载时自动补解析一次（防重复请求：同 url 进行中不重入；失败可手动重试）。
5. **不触发**的场景：代码块 / 行内代码 / 公式 / 标题输入框 / 只读或 `!editor.isEditable`；站内路径（`/notes/…`）与 `mailto:`/`tel:` 不要做成 embed（继续走行内链接或忽略）。
6. Esc / 点击外部关闭编辑对话框的现有行为不回归；工具栏「编辑链接 / 新标签打开」仍可用。

## 建议改动面

- 新增纯函数（便于单测），例如 `lib/editor/paste-url-embed.ts`（或放 `components/editor/` 旁）：
  - `isBareHttpUrl(text): string | null`（trim 后整段是单一 URL；复用/对齐 `normalizeLinkUrl`，只接受 http(s)）；
  - `shouldPasteUrlAsEmbed({ clipboardText, doc, selection })`：空段落（或整段仅空白）且可编辑且非代码/公式上下文 → true。
- `components/editor/tiptap-editor.tsx` `editorProps.handlePaste`：在文件粘贴之后、交给默认之前，检测裸 URL + 空段 → `preventDefault` + 插入 embed（可用 `insertContent` / `replaceBlock` 同类路径）并触发解析。
- `components/editor/extensions/embed.tsx`：
  - 抽出 `fetchEmbed` / 应用 attrs 的逻辑，挂载时若 `url && !title && !html` 自动拉一次；
  - 加载中 / 失败 / 重试 UI 用现有 token 与共享 Button（与代码块/图片工具栏气质一致）；
  - **安全**：继续强制 sandbox 去掉 `allow-same-origin`；不要改 oembed 白名单策略。
- `block-commands.ts`「嵌入」：插入后依赖 NodeView 自动解析即可（若 URL 已写入 attrs）；不要新后端。
- 测试：
  - 纯函数单测：`isBareHttpUrl` / `shouldPasteUrlAsEmbed` 边界（空段、段中、选区、代码块、站内路径、多行文本）。
  - EmbedView / 扩展测：挂载带 url 无 title → mock `/api/oembed` 后 attrs 更新；失败显示重试。
  - 可选轻量 e2e：空段粘贴 mock 域名 → 出现 `.organize-link-card` 或 embed frame（mock shim 已支持）。
- 不要改 blockId / document JSON 结构（只用已有 embed attrs）/ revision / 保存队列 / 角色 RPC / ydoc 保存顺序；不在编辑器祖先加 transform/contain；不新增 npm 依赖。

## 界面约束

- 只用现有设计 token 与共享组件（`Button`、已有 embed 工具栏样式、toast 可选）。
- 保持现有 e2e 选择器（`data-embed`、`.organize-link-card` 等）；若加 `data-embed-status` 同步测试。
- 移动端：加载/错误态不溢出视口；触屏可点「重试」「编辑链接」。

## 验收标准

- 空段落粘贴 `https://example.com/a`（mock）→ 出现链接卡片标题（非裸 URL 一行内链）；粘贴到「你好|世界」中间仍是行内链接。
- `/` → 嵌入（段内已是 URL）→ 自动出预览，无需再点「解析并嵌入」。
- 只读笔记、代码块内粘贴不建 embed。
- 本地 tsc / lint（零警告）/ 相关 vitest 全过；相关 e2e 过。
- CI 五项（verify、db-test、e2e-test、sw-e2e、collab-e2e）全绿后 squash 合并。
