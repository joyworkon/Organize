# 执行进度

- 基线：master 已 ff-only 同步，HEAD 92809c0（#493），当前 feat/notes-page-header-cover-icon。
- 工作区原有大量其他 handoff 文档改动/未跟踪文件，全部保留；仅显式暂存本任务代码和必要正式文档。
- 额度：工具列表无五小时/周用量查询，剩余未知。运行时未提供可核验精确模型标识，完成时如实说明。

## 勘察与决策

- 已读根 AGENTS、DESIGN、page-specs 笔记行、migration-plan 视觉与合同、tokens、ui-change-guide、共享 Popover/Button/Input、NotePageVisuals、notes/[id] 标题和传参、globals 各处页头规则、现有笔记组件测试及 e2e。
- 现有标题 Enter 实现 T1/T2（拆分标题、剩余文字移入首段、复用空首段、IME 防护），必须保留。缺少标题末行 ArrowDown 与首段起点 ArrowUp/Backspace 回标题；以 DOM/编辑器选区桥接补充，不重建 editor 或改保存协议。
- A：封面重定位独立草稿，拖动/键盘只改预览，保存一次调用原回调；取消/Esc 丢弃。保留 range 作为有名称的无障碍辅助。
- B：独立 NoteIconPicker，现有 Radix Popover + Button/Input，本地分组关键词；recent 最多16，存储不可用降级；网格方向键与 Escape 原语还焦点。
- C：保持 images bucket、用户/note-covers 路径、5MB 与 image 类型限制。单飞上传，原图保留，状态遮罩不伪造百分比；失败区域保留 File 并重试；只读无上传/拖放写入。
- D 跳过：attachment-package 扫描 storage/http/data URL；export/schema/restore 原样保留 cover_url，attachment-restore 仅重写 URL；NotePageVisuals backgroundImage 使用 url(...)，子页面只展示标题/emoji（不展示封面），卡片/分享未形成通用渐变值解释合同。不能确认 CSS 渐变字符串跨消费者正确，故不扩展字段语义。
- E：沿用现有中性 token、760px 内容轴；修正 visibility:hidden 导致键盘不可直接 Tab 的问题，改透明但可聚焦；hover:none 常显；手机/粗指针44px；现有 .note-page-* 选择器保留。
- 测试采用现有 React createRoot + Vitest/jsdom 风格，补真实浏览器键盘/截图验证。截图放本地 handoff，不提交。

## 实现与验证

- A/B/C/E/F 已实现。重定位按真实裁剪溢出高度换算拖动，预览不写库，保存一次回调。键盘与无障碍range、Esc/取消/还焦点均覆盖。
- 浏览器验证发现React捕获阶段读编辑器选区偏早，快速方向键有旧位置；改为现有 TipTap editorProps.handleKeyDown 中调用纯导航函数、最新回调经ref读取，并用DOM实时caret兼容selectionchange延迟。未改实例依赖、保存、扩展、JSON/ID。
- 浏览器验证发现图标区遮挡封面底部保存按钮，重定位封面局部z-index修复；无图标封面布局44px操作行与图标重叠后余量对齐，手机图标72/重叠28px。
- 新增20条单测（15组件+5导航）和3条浏览器E2E；本地新E2E与已有first-keystroke共4条通过（8.5秒，3300 mock dev）。真实协作E2E由CI collab-e2e验证。
- 全量 Vitest 392 files passed / 1 skipped，3253 passed / 2 skipped（总3255）；tsc、npm run lint通过。最后样式调整后再跑一轮最终验证。
- 24张实际笔记页截图：1440/390 × light/dark × 有封面有图标、有封面无图标、无封面无图标、无封面有图标、选择器、重定位。无横向溢出（scrollWidth = viewport）。另4张只读实际组件fixture截图（各含四种组合），明确为fixture而非真实后端权限截图；只读交互另有组件测试与CI协作门禁。
- 截图与脚本保留本目录screenshots/与*.cjs，不提交。临时视觉检查路由和本地Playwright配置已删除；只使用自启3300服务，稍后关闭。
- 首次tsc误在根目录执行，仅提示无tsc（失败）；已在apps/web按指定命令成功验证，未安装依赖。首次全量焦点断言过早失败，改等待真实焦点恢复后全量通过。
- 最终验证：临时路由删除后 .next/types/validator.ts 仍引用它，先运行 `npx next typegen` 重新生成（无源码变化），再按要求执行 `npx tsc --noEmit`、`npm run lint`、`npx vitest run`，全通过：3253 passed / 2 skipped；git diff --check（仅本任务文件）通过。3300服务已用自己的PTY Ctrl-C关闭，3000/3200未操作。

## PR/CI

- 分支提交：3360dda（feat(notes): improve page header cover and icon interactions）。
- PR：https://github.com/joyworkon/Organize/pull/494 。已推送并创建；此后不推仅文档/PROGRESS提交。
- `gh pr checks 494 --watch` 观察五项门禁中，尚未合并。

### 首轮CI失败与收敛

- 首轮 run 39522648859：verify / db-test / sw-e2e / collab-e2e 成功，e2e-test 仅新标题导航测试失败（两次ArrowLeft后ArrowUp未回标题）。CI未上传可下载artifact，已读取失败日志；没有合并。
- 本地补做 mock 生产构建 `NEXT_PUBLIC_MOCK_BACKEND=true ORGANIZE_E2E=true pnpm exec next build` 成功，并在自启3300 `next start`复验：旧测试重复5次中1次失败，确认非仅Linux问题。
- 测试直接设置DOM起点但不等标题拆分保存完成时，选区也会被后续渲染恢复到原末尾；修正fixture：等实际「已保存」，显式建立并断言首段折叠光标起点，再发真实ArrowUp。生产导航代码无需变化，不调整保存/metadata事务合同。
- 补2条单测：DOM已到首块起点但editor状态滞后时应回标题；DOM已移入正文但状态仍在起点时不应跳标题。当前新增22条单测（15组件+7导航），总3255 passed / 2 skipped。
- 修正后的标题浏览器测试在生产服务上10次重复全通过（19.7秒）；最终全套相关测试再次验证中。
- 第二轮本地最终验证：tsc/lint通过；Vitest 392 files passed / 1 skipped，3255 passed / 2 skipped（总3257）；四条相关E2E生产服务重复三轮12/12通过（13.3秒）。3300生产服务已Ctrl-C关闭，本地Playwright配置已删除。
- 测试修正提交619dd55（仅两个测试文件，非文档提交）已推送同一PR #494；PR描述证据已更新。第二轮五项CI观察中，尚未合并。

## Caretaker 2026-10-20 ~18:17 PDT
- CI 五项全绿（head 619dd55）。Codex 于 ~21:03 EDT 触额度退出。正在 squash-merge #494，写 HANDOFF，切 ZCode 做下一画布任务。

## Caretaker 合并完成 2026-10-20 ~18:17 PDT
- squash-merge #494 → master `0ef5b21`。HANDOFF 已写。下一切 ZCode 做 canvas-link-card-embed。
