# 笔记：空白页「快速开始」起步模板

## 现状问题
- 新建笔记后正文是空的，只有占位提示。用户每次写会议纪要、周报、读书笔记、项目计划都要自己从零搭结构（标题、待办、表格……）。
- 现有「笔记模板」（note-page-menu.tsx 里 `template-*`）只是**视觉样式**（标题/卡片外观），不是内容起点；任务侧有 task-templates-dialog，笔记没有对应能力。
- 阅读库「写读书笔记」已有 `lib/reading/reading-note.ts` 的 `buildReadingNoteContent` 生成初稿结构，可参考其 JSONContent 写法。

## 目标行为（用户可感）
1. 打开一篇**正文为空**且当前用户**可编辑**的笔记时，在正文区域（标题下方、编辑器内容上方或空正文处）显示一块轻量的「快速开始」面板：
   - 选项：空白页（关闭面板直接写）、会议纪要、周报、读书笔记、项目计划、待办清单（至少 5 个内容模板）。
   - 每个选项有图标 + 名称 + 一行说明；风格与现有卡片/按钮统一（只用现有 token 与共享组件，参考 DESIGN.md、docs/ui-change-guide.md）。
2. 点击某模板：在编辑器里一次性插入该模板结构（标题层级 heading、待办 taskList、表格/分栏/标注 callout 等现有节点），作为**一个可撤销事务**（Cmd/Ctrl+Z 一步撤回回到空页并重新出现面板）；光标落到第一个需要填写的位置。会议纪要/周报的日期用今天（本地时区）。标题为空时可顺带填入模板默认标题（如「会议纪要 10月22日」），标题已有内容则不覆盖。
3. 用户一开始打字、粘贴、用斜杠菜单插入任何内容，面板立即消失；正文重新变空时（如全部删除）面板可再次出现。
4. 键盘可达：Tab/方向键在选项间移动，Enter 选择，Esc 关闭（本次打开会话不再显示）；有合理 aria（role/label）。
5. 只读/查看者/未完成协作握手（`!capabilities.canEdit || !collabResolved`）、历史版本预览、恢复草稿对话框时**不显示**。
6. 手机宽度下排成两列或单列，不溢出；明/暗主题都正常。
7. 不影响「空白笔记离开时自动丢弃」逻辑（lib/notes/empty-note.ts）：没选模板直接离开，仍按原规则丢弃；选了模板则视为有内容。

## 建议改动文件
- 新增 `apps/web/lib/notes/starter-templates.ts`：纯函数，按模板 id 生成 JSONContent（入参含今天日期），可单测。
- 新增 `apps/web/components/notes/note-starter-templates.tsx`：面板 UI。
- `apps/web/app/(main)/notes/[id]/page.tsx`：根据 `isEmptyDoc`、capabilities、collab 状态决定显示；通过 `editorRef.current` 的 commands（`insertContent`/`setContent` 走普通用户事务，**不要**用 hydrate/系统来源）插入。
- 需要时复用 `components/editor/block-utils.ts` 的块 id 规则（插入后 UniqueID 扩展自动补 blockId，勿手写 blockId）。
- 测试：`starter-templates.test.ts` 单测（每个模板结构合法、日期格式）；新增 e2e `apps/web/e2e/notes-starter-templates.spec.ts`（新建笔记→看到面板→选会议纪要→内容出现、面板消失→撤销回空页面板重现→Esc 关闭；查看者看不到）。

## 约束
- 不改 blockId / document JSON schema / revision / 保存队列 / 角色 RPC / ydoc 保存顺序；不为排版重建 editor 实例；不在编辑器/画布祖先加 transform/contain。
- 保持现有 e2e 选择器；如必须改相关测试，同步改。
- 只用现有设计 token 与共享组件。

## 验收标准
- 上述 1–7 行为全部满足；tsc / lint / vitest 全过；新增 e2e 与现有笔记相关 e2e（note-templates、notes-*）通过。
- PR 描述先写用户可感变化，附明/暗/手机宽度截图（截图放本目录，不提交）。
