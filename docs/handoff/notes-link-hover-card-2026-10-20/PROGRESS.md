# 执行记录（仅本地）

## 目标与约束
完成 TASK.md 的链接卡片、行内编辑、选区粘贴 URL，验证并合并 PR。保持 mark/JSON/blockId/保存/角色协议；不新增依赖，不影响全局 ⌘K，不动 3000/3200 进程。TASK/PROMPT/PROGRESS 不提交。

## 基线与勘察
- master 已执行 checkout + pull --ff-only，HEAD 9b324ef（#487），祖先确认通过；分支 feat/notes-link-hover-card。
- 切换未被本地文档改动阻挡，未 stash；原有交接资料全部保留。
- 已读 DESIGN.md、页面规格/迁移计划、ui-change-guide、editor-extensions、bubble-toolbar、EditorPopover、tiptap-editor 的 editorProps/只读切换、internal-link-state 与 lib/note-links、代码/图片工具栏、bubble-toolbar 单测及编辑器 E2E。
- 实测：真实 TipTap Editor + StarterKit + 当前 Link.configure({openOnClick:false})，用 EditorView.pasteText 验证：选中文字粘贴 https URL 保留原文字并加 link mark；裸 URL 粘贴会加 mark；输入 example.com 后输入空格会自动成链，默认 http://example.com。临时 baseline 测试 1/1 通过（jsdom 补 ClipboardEvent）。因此 C 复用内建行为，只补回归测试；文件粘贴优先路径不改。
- 当前 handleClickOn：内部链接普通点击会导航；Ctrl/Meta 点击会 window.open。将统一到卡片交互，内部路由使用 router.push，外链经过安全协议检查。
- 内部链接标题/有效性直接复用父层 internalLinkStates，不新增请求。
- EditorPopover 已提供 body portal、viewport 边界、Esc/外点/滚动关闭；卡片不 autofocus，输入编辑时才聚焦。
- 不做可选链接快捷键，保留全局 ⌘K。
- 没有可用额度查询工具；五小时/周剩余额度未知。运行时未提供可验证实际模型 id，完成报告不得把预期 id 当作已确认值。

## 进度
实现中。

## 本地实现与验证完成
- 卡片：300ms hover / 折叠光标 / 触屏点击；打开、复制、编辑、取消链接；跨卡片保持、Esc/外点/滚动关闭；只读只显示打开/复制。
- 行内 URL 表单替换链接 showPrompt，Enter 应用/IME 不提交/Esc 取消，显式移除；裸域名补 https，拒绝危险协议、凭据 URL、明显非法主机名。
- 内部标题与失效状态复用 internalLinkStates；应用内路径走 router，外链 noopener/noreferrer。外站 URL 即便含 /notes/ 也不误判为本应用资源。
- 原选区按事务映射；目标内容/marks 被远端改变或降权时关闭编辑器，防止把操作写到过期范围。
- 内建选区粘贴与 autolink 已验证并保留，默认裸域名协议改 https；文件 handlePaste 路径未改，E2E 验证图片优先于剪贴板 URL 文字。
- 没有新增快捷键，保留命令面板既有输入区屏蔽与全局 ⌘K。
- 视觉复用 EditorPopover、Button、Input 与中性明暗 token。390px 底部小卡、1440px 锚定卡片；截图已目视复核，保留 evidence/，不提交。
- npx tsc --noEmit：通过。
- npm run lint：通过，无 lint 警告/错误（Next lint 自身有弃用提示）。
- npx vitest run：376 文件通过 / 1 跳过；3129 测试通过 / 2 跳过。既有 notification jsdom window.focus 提示未导致失败。
- 新增链接 E2E：4/4 通过；既有 note-edit-state 6/6、note-image-controls 5/5 通过。浏览器为本机 Chromium，未声称真机覆盖。
- 初轮 E2E 的错误已解决：alert 选择器撞 Next route announcer；空段落点击未折叠之前选区；Next dev indicator 遮住手机底部按钮（测试里隐藏开发专用 portal，生产不存在）。截图发现旧网页卡片 CSS 重名，已改独立类名。
- 模型：本会话 turn_context.model 确认 gpt-6.1-sol；config.toml 仅作旁证，不当作实际派发证据。
- 额度：会话 token_count.rate_limits 的最近可用记录，五小时已用 56% / 剩余 44%，周已用 24% / 剩余 76%；这不是持续监控工具。

下一步：提交 → PR → 等五项 CI → squash merge → master 同步。

## PR / CI
- 功能提交：9df1980，分支 feat/notes-link-hover-card。
- PR：https://github.com/joyworkon/Organize/pull/488
- TASK / PROMPT / PROGRESS / evidence 均未提交。开 PR 后不推只含文档的提交。
- 最新可用会话额度记录：五小时已用 64%（剩余 36%），周已用 26%（剩余 74%）。
- 已停止本任务启动的 3100 开发进程；未操作 3000/3200。
- 正在运行 gh pr checks 488 --watch，待 verify / db-test / e2e-test / sw-e2e / collab-e2e 全绿。
