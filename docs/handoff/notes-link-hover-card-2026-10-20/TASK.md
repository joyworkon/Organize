# notes-link-hover-card-2026-10-20：笔记链接浮层卡片 + 行内链接编辑

方向：笔记编辑体验（2026-10-19 Kode 指定：功能 / 界面统一 / 用户体验，重点笔记、画布、日历）。

## 现状问题（已勘察，执行者须自行复核）
- `components/editor/editor-extensions.ts` 里 `Link.configure({ openOnClick: false })`（@tiptap/extension-link ^2.6.6）。正文里的链接点了没反应，也没有任何悬停 / 光标进入时的卡片：用户看不到链接指向哪里，无法一键打开、复制或取消链接。
- 唯一的编辑入口是 `bubble-toolbar.tsx` 的 `addLink`：先选中文字 → 气泡工具栏 → 弹一个通用 `showPrompt` 模态框输入 URL，「留空可取消链接」这种隐式操作不直观；不校验 URL，输入 `example.com` 会变成相对链接。
- 内部笔记链接（`lib/note-links` 的 `internalLinkKeyFromHref`、`extensions/internal-link-state.ts` 已有有效/失效装饰）在卡片层面没有体现标题或失效状态。
- 选中文字后粘贴 URL 是否会直接变成链接、裸 URL 粘贴/输入是否自动成链（autolink / linkOnPaste 默认值）需要实测确认；`tiptap-editor.tsx` 的 `handlePaste` 只处理文件，不能被破坏。

## 目标行为
A. **链接浮层卡片**：光标（折叠选区）落在链接内，或鼠标悬停链接约 300ms，在链接下方显示一个小卡片（复用 `EditorPopover` 或同类现有弹层与共享 `Button`、设计 token）：
   - 显示链接地址（过长截断，title 显示全量）；内部笔记链接显示目标笔记标题，失效链接显示「链接目标不可用」类提示（复用现有 internal link state，不新增请求风暴）。
   - 按钮：打开（外链新标签 `noopener`；内部链接走应用内路由）、复制链接、编辑、取消链接。
   - 鼠标从链接移到卡片上卡片不消失；移开 / Esc / 点外面 / 滚动后关闭；不抢编辑器焦点（打开卡片不改选区）。
   - 只读 / 协作 viewer：只显示打开、复制。
   - 手机窄屏：点链接（光标进入）显示同一卡片，不靠 hover。
   - ⌘/Ctrl+点击链接直接打开（与 openOnClick:false 下普通点击仍是放光标不冲突）。
B. **行内链接编辑器** 替换 `showPrompt` 模态：在选区/链接附近的小弹层里输入 URL；Enter 应用、Esc 取消；显式「移除链接」按钮；裸域名自动补 `https://`，明显非法输入给出行内错误且不应用；编辑已有链接时预填。气泡工具栏的链接按钮和卡片里的「编辑」都打开它。
C. **粘贴**：选中非空文字时粘贴一个 URL → 把选中文字变成该链接（不替换文字）；裸 URL 粘贴/输入按 TipTap Link 的 autolink/linkOnPaste 成链（若已生效就只补测试）。文件粘贴路径保持不变。
D. 快捷键（可选，谨慎）：全局 ⌘K 是命令面板，**不得破坏**。若要加编辑器内链接快捷键，只能在编辑器聚焦且有非空文字选区或光标在链接内时拦截，并同步更新快捷键说明；判断风险大就不做，在 PR 里说明。

## 可能改的文件
- `apps/web/components/editor/editor-extensions.ts`（Link 配置，如 autolink/linkOnPaste/保护协议，不改 schema/mark 名称）
- 新增如 `components/editor/link-hover-card.tsx`、`components/editor/link-editor-popover.tsx`、`lib/editor/link-url.ts`（URL 规范化纯函数）
- `components/editor/bubble-toolbar.tsx`（链接按钮改开行内编辑器）
- `components/editor/tiptap-editor.tsx`（挂载卡片；粘贴到选区成链，若需）
- `app/globals.css`（只用现有 token）
- 对应测试；`docs/ui-change-guide.md` 若有编辑器责任映射则补一行

## 约束
只用现有设计 token 和共享组件，不引入新 UI 库/新依赖；不为排版重建 editor 实例（不要把新状态放进 useEditor 依赖数组）；不改 blockId / document JSON / Link mark 结构 / revision / 保存队列 / 角色 RPC / ydoc 保存顺序；不在编辑器祖先加 transform/contain；保持现有 e2e 选择器（必要时同步改测试）。

## 验收标准
1. 光标进入或悬停链接出现卡片，内容与按钮符合 A；只读模式只显示打开/复制；Esc/点外关闭；不改变选区。
2. 卡片「编辑」与气泡工具栏链接按钮打开行内编辑器，Enter 应用、Esc 取消、移除链接可用；`example.com` → `https://example.com`；非法输入有行内错误。
3. 选中文字粘贴 URL 变成链接且文字不变；文件粘贴不受影响。
4. 内部笔记链接卡片显示标题或失效提示，打开走应用内路由。
5. 新增 URL 规范化纯函数单测 + 卡片/编辑器组件测试（打开、复制、取消链接、只读、Esc）；本地 `npx tsc --noEmit`、`npm run lint`、`npx vitest run` 全过；CI 五项全绿后 squash 合并。
6. PR 描述先写用户能感受到的变化，再写技术细节与视觉变化。
