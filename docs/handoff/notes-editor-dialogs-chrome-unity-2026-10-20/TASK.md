# notes-editor-dialogs-chrome-unity-2026-10-20 — 笔记编辑器对话框 + 手机目录与设计系统统一

> 执行 Agent：**Grok Build grok-4.7**
> 难度：中（`editor-dialogs` 自制 Modal/裸 button → 共享 `Dialog`/`Button`；笔记页 TocMinimap 开 `mobileSheet`；不动评论/建议 API 与 blockId）
> 规划：Organize 接力看护 / 程序员；方向：**笔记** / 构思画布 / 日历 UX

仓库：`/Users/k/Documents/ZCode/Organize`。基线：master **`8e4d79c`**（#474 calendar-task-peek-panel 刚合并）。只做下面这一包，不要扩大到斜杠菜单、bubble（已统一）、查找条（已做）、画布、日历、API/加载诚实性。

## 用户能感受到的变化

1. 打开块「评论 / 编辑建议 / 移动到 / 万事问 AI / AI 速记」时，对话框的关闭钮、主操作、次要操作和别处一样：共享 Button 焦点环、禁用态、主色主按钮；不再像另一套自制弹层。
2. 手机上看笔记、打开目录时，和阅读页一样有底部目录抽屉（`mobileSheet`），不必只靠桌面左侧刻度。

## 现状问题（已查代码，master `8e4d79c` / #474）

1. **`apps/web/components/editor/editor-dialogs.tsx`（约 482 行）** 自建 `Modal`（`editor-dialog-backdrop` + `editor-dialog`）+ 大量裸 `<button>` / `<button className="primary">`。块评论、建议、移动、Ask AI、AI 速记全走这套。查找条任务（#472）已明确**不要顺手**做「评论/建议 Button 统一」——本任务补上。
2. 对比：bubble（#461）、斜杠/块菜单（#466 一带）、画布 chrome 已用共享 `Button`；历史确认用共享 `Dialog`（`note-history-dialog.tsx`）。`docs/ui-change-guide.md`：L1 原语全站唯一 Button/Dialog。
3. **笔记页目录**：`notes/[id]/page.tsx` 渲染 `<TocMinimap … />` **未传** `mobileSheet`；阅读页 `library/[id]/page.tsx` 已 `mobileSheet`。窄屏笔记几乎没有可用的目录列表入口（桌面刻度在 `hidden`/窄屏逻辑下不可用）。查找条任务同样 defer 了 TOC mobileSheet。

已有、不要重做：页面评论侧栏空态（#457）；查找替换条（#472）；bubble / 块菜单 Button 统一；评论/建议 fetch 与 accept/reject 写路径；blockId / document JSON。

## 目标行为

### A. 编辑器对话框 chrome → 共享 Dialog + Button

1. 将 `editor-dialogs.tsx` 的 `Modal` 壳改为共享 `Dialog` / `DialogContent` / `DialogHeader` / `DialogTitle`（`@/components/ui/dialog`），保留：
   - Esc / 点遮罩关闭（与现有 `onClose` 一致）
   - `wide` 宽对话框（评论、建议、Ask AI 等）用 `DialogContent` className 控制 `max-w`（可参考历史 Dialog）
   - `aria-label` / 标题文案不变
2. **所有动作按钮**改为共享 `Button`：
   - 主操作（发送、保存建议、接受、生成、替换原区块等）：`variant="default"`（或现有 primary 语义）
   - 次要（拒绝、插入到下方、取消回复、重试、关闭）：`variant="ghost"` 或 `outline` / `secondary`，图标钮用 `size="icon"` 并带 `aria-label`/`title`
   - 危险删除（删线程等）：`variant="destructive"` 或 ghost+危险可见样式，**行为与现网一致**（不要改确认流程若原本没有）
3. 输入框/textarea 可继续用现有 `editor-dialog` 相关 token 样式，或改为与 Dialog 内表单一致的 border/ring；**不要**引入新 UI 库。
4. **行为零回归**：`CommentDialog` / `SuggestionDialog` / `MoveDialog` / `AskAIDialog` / `AINotesDialog` 的 API 调用、乐观/错误文案、加载/空态、accept 时块快照校验、录音状态机——逻辑不变，只换壳与按钮。
5. `globals.css` 里仅服务于旧 Modal 裸 button 的规则可删减或保留兼容；优先让共享 Button 生效，**不要**为了旧 class 砍掉 `focus-visible:ring`。
6. 若 `AINotesDialog` 录音 UI 密度特殊，允许保留脉冲动画区域结构，但开始/停止/关闭等控件仍用 `Button`。

### B. 笔记页 TocMinimap `mobileSheet`

1. `apps/web/app/(main)/notes/[id]/page.tsx`：`<TocMinimap … mobileSheet />`（与阅读页一致）。
2. 不改 `TocMinimap` 内部算法；若抽屉关闭钮仍是裸 button，可顺手改成共享 `Button`（小改，同一 PR 可接受）。
3. 桌面左侧刻度行为与 `tocOpen` localStorage 偏好不变。

### C. 测试与验收

1. 新增或扩展组件/轻量测：至少覆盖 Dialog 打开时主按钮为共享 Button（可查 role/name）、关闭可调用、评论空态文案仍在；Toc 在 notes 页传入 `mobileSheet`（可测 props 或 mock 断言）。
2. 本地：`apps/web` 下 `npx tsc --noEmit`、lint、`npx vitest run` 全过。
3. 开 PR，CI 五项全绿后 squash 合并；PR 描述先写用户能感受到的变化。

## 明确不做

- 不改 blockId / document JSON / revision / 队列 / 角色 RPC / ydoc 保存顺序
- 不为排版重建 editor；不在 editor 祖先加 transform/contain
- 不改评论/建议 REST 契约与权限；不重做页面评论侧栏
- 不引入新 UI 库；不做斜杠/bubble/查找条（已完成）
- 不做画布、日历、API 诚实性任务

## 主要改哪些文件

- `apps/web/components/editor/editor-dialogs.tsx`（主改）
- `apps/web/app/globals.css`（可选：清理仅服务旧 Modal 裸 button 的规则）
- `apps/web/app/(main)/notes/[id]/page.tsx`（`mobileSheet`）
- `apps/web/components/toc/toc-minimap.tsx`（可选：抽屉关闭钮 Button）
- 相关 `*.test.tsx` / 新建测

## 验收标准

- [ ] 五种 editor dialog 均用共享 Dialog 壳 + 共享 Button 主/次/关
- [ ] 键盘 Tab 可见 focus-visible ring；主操作禁用态正确
- [ ] 评论/建议/移动/AI 原有成功与失败路径手工或单测覆盖关键点
- [ ] 笔记页 TocMinimap 启用 mobileSheet；窄屏有目录抽屉入口
- [ ] tsc / lint / vitest 绿；CI 五项绿后 squash 合并进 master
