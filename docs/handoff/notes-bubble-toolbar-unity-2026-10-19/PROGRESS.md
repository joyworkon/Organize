# 执行进度（仅本地，不提交）

- 步骤 1：已读取 TASK、DESIGN、page-specs、migration-plan、ui-change-guide、BubbleToolbar、共享 Button 和画布 aria-pressed 实现。
- 基线：master 6bf14fd（#460），已 pull --ff-only；分支 fix/notes-bubble-toolbar-unity。无关本地交接文件保持原样，无需 stash。
- 自制按钮清单：BubbleButton 七种格式动作；块类型、颜色、表情、插入、更多五个 Dropdown 触发器；MenuItem 块类型/插入/更多菜单行；ColorMenuRow 三组色板行；EmojiPicker 表情格；InsertMenu 的表格入口与返回按钮（不改 TableGridPicker 内控件）。
- 额度：工具目录无五小时/周额度查询能力，剩余额度未知。
- 步骤 2：BubbleButton 已使用共享 ghost/icon Button，保留 title、增加 aria-label 与布尔 aria-pressed，保留原格式命令。
- 步骤 3：块类型/颜色/表情/插入/更多触发器已使用 Button，全部增加 aria-expanded，沿用原 Dropdown open 状态和点击/外点关闭行为。
- 步骤 4：块类型/插入/更多/色板行及表情格使用 ghost Button；表情格保留紧凑密度、可访问名称和共享 focus-visible ring；未改表格选择控件本体。
- 步骤 5：静态 diff 核对全部 TipTap chain、prompt、上传/表格/引用回调语义未改，props 未改，无祖先 transform/contain，无编辑器重建。新增组件测试 12 项通过。初次测试 mock 将 toggleHeading 写成 setHeading，已修正测试 mock 后通过，业务命令未改。
- 步骤 6 开始：执行完整 tsc / lint / vitest；不在本地启动 e2e 或占用/终止 3000、3200 服务。额度查询能力仍不可用。
- 步骤 6 本地验证全部退出码 0：corepack pnpm -C apps/web exec tsc --noEmit；corepack pnpm -C apps/web lint（无警告/错误）；corepack pnpm -C apps/web exec vitest run（318 passed / 1 skipped files；2508 passed / 2 skipped tests，含新增 12 项）。日志 /tmp/notes-bubble-toolbar-{tsc,lint,vitest}.log。全量测试保留既有 jsdom window.focus 等预期 stderr，不影响通过。
- diff 核对范围仅 bubble-toolbar.tsx 与新增组件测试；保留 table-insert-menu-item / table-grid-back 选择器；未运行本地 e2e。
- 步骤 6 提交 e344fc9（仅两个业务文件），已 push fix/notes-bubble-toolbar-unity；PR #461：https://github.com/joyworkon/Organize/pull/461 。PR 后不再推纯文档提交，PROGRESS 保持本地。
- 正在持续等待 CI 五项全部成功，尚未合并。
- CI 阶段：verify（3m19s）、db-test（1m32s）、e2e-test（8m22s）、sw-e2e（3m30s）均成功；持续通过 gh pr checks 461 --watch 等待 collab-e2e，尚未合并。未推 PR 后文档提交。
- 步骤 6/7 完成：CI 五项 verify / db-test / e2e-test / sw-e2e / collab-e2e 全部 SUCCESS（watch 正常退出 0）。CI run https://github.com/joyworkon/Organize/actions/runs/39324365298 。collab-e2e 用时 10m21s。
- 已 gh pr merge 461 --squash --delete-branch，并匹配 head e344fc978bf0ffd29a48a88e2e5af9c623cbe409；合并 commit e0c4f0e29b14701c81999f5fe7f1814683db774f，2026-10-19T21:13:37Z。
- 已回到 master 并 pull --ff-only origin master；本任务特性分支已删除，无业务文件未提交改动；原有交接目录修改/未跟踪文件保留，PROGRESS 本地 only。无需 stash。
- 完成定义全部满足，无本任务遗留项。额度查询不可用，五小时/周额度仍未知。
