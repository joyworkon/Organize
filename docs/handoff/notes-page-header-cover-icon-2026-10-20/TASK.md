# 任务：笔记页头（图标 / 封面 / 标题区）体验升级

方向：笔记编辑体验（Kode 2026-10-19 起：功能、界面统一性、用户体验；重点 笔记 / 画布 / 日历）。上一任务为日历就地快速新建（PR #493 → 92809c0）。

## 现状问题（已查代码）
- `apps/web/components/notes/note-page-visuals.tsx`：
  - 封面位置只能点「调整封面位置」后拖一个 range 滑块（`note-cover-position`），不直观；没有「拖动封面图片本身重定位 + 完成/取消」的模式，也不支持键盘微调后确认。
  - 图标选择 `EmojiPopover` 是固定 `PAGE_EMOJIS` 网格：无搜索、无分类、无最近使用、无随机、无键盘方向键导航，按钮没有 aria-label（只有 emoji 字符）。
  - 封面只能上传本地图片；上传中只有按钮内转圈，封面区没有占位/进度；上传失败只走 onError 文案。没有拖放图片到封面区上传。
  - 「添加图标 / 添加封面 / 添加评论」悬停出现（globals.css `.note-page-title-zone .note-page-add-btn`），触屏设备和键盘焦点下的可发现性要确认；按钮尺寸手机需 ≥44px 目标。
- 标题区 `app/(main)/notes/[id]/page.tsx` 的 titleRef/handleTitleKeyDown：请核查 Enter 进入正文第一块、↓ 从标题末行进正文、正文首块行首 ↑/Backspace 回到标题等是否完整，缺的补上（不改保存逻辑）。

## 目标行为
A. **拖动重定位封面**：点「调整位置」进入重定位模式，封面上出现「拖动图片调整位置」提示，指针拖动直接改垂直位置（实时预览），「保存位置」/「取消」两个按钮；Esc 取消、Enter 保存；键盘 ↑/↓ 微调。仅保存时调用现有 `onCoverPositionChange`（一次写入，不要拖动过程中每帧保存）。去掉旧 range 滑块或保留为无障碍辅助（自定）。
B. **图标选择器升级**（仍用现有 Popover，不引入新库/emoji 库；数据可在本地常量里扩充并分组）：顶部搜索框（按中文关键词/英文名匹配，可在常量里给每个 emoji 配关键词）、分类标签（如 常用/表情/物品/符号/自然 等）、「最近使用」（localStorage，最多 16 个，纯 UI 偏好）、「随机」按钮、「移除」；方向键在网格内移动、Enter 选中、Esc 关闭并把焦点还给触发按钮；每个按钮有 aria-label。
C. **封面上传体验**：支持把图片拖放到封面区（有封面时替换）或页头「添加封面」区域；上传中封面区显示占位/半透明遮罩 + 进度态；失败在封面区就地显示错误与「重试」。保留现有文件类型/大小限制与上传路径。
D. **可选：预设封面**（几种用现有 token 色生成的渐变或纯色）——仅当你确认 `cover_url` 在备份导出/附件打包/恢复（`lib/backup/*`）、笔记卡片、子页面列表（`note-child-pages.tsx`）、分享/只读页里都能正确处理非 storage 的值时才做；否则跳过并在 PROGRESS 写明原因。不加 migration、不改表结构。
E. **页头可发现性与统一性**：悬停出现的添加按钮在键盘 focus-within 和触屏（`@media (hover: none)`）下常显；手机 44px 目标；有封面/无封面、有图标/无图标、只读四种组合下间距统一（对照 `docs/design/page-specs.md`、`migration-plan.md` 视觉章节、`tokens.json`），深浅色都检查。
F. **标题 ⇄ 正文键盘衔接**：补齐上面列出的缺口（若已有则保持并补测试）。

## 涉及文件（预估）
- `apps/web/components/notes/note-page-visuals.tsx`（主要；可拆出 `note-icon-picker.tsx`、`note-cover-reposition` 等）
- `apps/web/app/(main)/notes/[id]/page.tsx`（仅标题键盘衔接/传参，不动保存会话）
- `apps/web/app/globals.css`
- 新增/更新单测：`note-page-visuals.test.tsx` 等；如合适加一条 e2e（不改现有选择器）

## 约束
- 只用现有设计 token 与共享组件（Button、Popover、Input 等），不引入新 UI 库或 emoji 库。
- 不为排版重建 editor 实例；不改 blockId / document JSON / revision / 保存队列 / 角色 RPC / ydoc 保存顺序；不在编辑器祖先加 transform/contain。
- 不加 migration、不改 RLS；icon / cover_url / cover_position 字段语义不变。
- 只读模式行为不变（不可编辑）。保持现有 e2e 选择器。

## 验收
- tsc / lint / vitest 全过，新增测试覆盖：重定位保存/取消/Esc/键盘、选择器搜索/分类/最近使用/方向键/Esc 还焦点、拖放上传与失败重试、标题⇄正文键盘。
- 1440 与 390 宽，浅/深色截图自查（本地保留）。
- PR 描述先写用户能感受到的变化；CI 五项全绿后 squash 合并。
