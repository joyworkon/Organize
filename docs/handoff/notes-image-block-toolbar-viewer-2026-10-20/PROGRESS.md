# 执行进度（仅本地，不提交）

- 模型：GPT-6（Codex；运行时未提供更细型号）。五小时及周额度：无查询工具，未知。
- 已读取 TASK、DESIGN、页面规格、迁移计划、UI 责任地图及指定源码。
- master 已执行 checkout / pull --ff-only，HEAD=2072ef5acbbd9e805bda839c9a65d09acf921bf4，包含 #480。
- 分支：feat/notes-image-block-toolbar-viewer。开始时有大量已有 docs/handoff 本地文件，本次不提交、不删除。

## 勘察结论

- ResizableImage 继承 Image，持久化 src/alt/title/width；右侧一个手柄、双击清宽度。原先在 setLiveWidth 更新器中写模型，需移出，保证单事务提交。
- TipTap addAttributes 默认 null 仍会被 getJSON 序列化；新增 align 会改变所有旧图片 JSON。按 TASK A 的显式回退条款放弃对齐，不改 schema/JSON；会在 PR 披露。保留旧图片默认布局和现有 DOM 选择器。
- useEditorUpload 有文件选择→/api/upload→失败 base64 回退；将复用并增加替换回调，异步完成复查实例/权限/目标身份，保留 width/alt。
- BubbleToolbar 是独立文字工具栏；挂载点 shouldShowTextToolbar 原未排除图片 NodeSelection；将补显式排除并验证，保留现有块菜单/拖块/多选和角色链。
- editor.isEditable 由 tiptap-editor 的 editable 与 collabSeedBlocked 联动；NodeView 以该值为权限依据，并监听更新防止动态降权后仍显示编辑入口。
- EditorPopover 是 body portal，带外点/Esc/滚动关闭；图片工具栏需要跟随图片滚动并钳制视口，因此用独立 portal，内部复用 Button、Radix DropdownMenu/Popover、Dialog。
- prompt-dialog 为全局 Promise Dialog；alt 使用同样的共享表单组件和 Popover，保存防 IME Enter。
- globals.css .organize-image / .organize-image-frame / .organize-image-resizer 必须保留。查看器只对图片本身 transform，不给编辑器祖先添加 transform/contain。
- 相关现有 e2e 未直接命中图片 resizer 选择器（已全目录检索）；后续补图片交互覆盖。

## 状态

实现中；尚未运行验证、提交、创建 PR。

## 实现与本地验证完成（待 PR / CI）

- 图片工具栏：四档宽度、alt 表单（Enter 保存/Esc 取消）、替换、查看、复制、打开/下载、可撤销删除；只读隐藏修改入口。
- 双侧手柄支持方向键/Shift/Home/End、ARIA 数值与拖动尺寸提示。仅指针结束一次模型写入，取消不写。
- 查看器复用 Radix Dialog（body portal、焦点陷阱/恢复），滚轮/按钮缩放、平移、双击适应/100%、双指缩放、Esc/遮罩关闭、alt 底部展示。
- 图片控件键盘事件复用现有编辑器 keymap；补测手柄聚焦时 Cmd/Ctrl+Z。
- 截图检查发现 Dialog 原有 enter 动画会使全屏层短暂偏移，已用局部高优先级样式关闭该动画，E2E 断言实际全屏坐标/transform/animation。
- align 依据 TASK 显式回退条款未添加，旧文档 getJSON/getHTML 严格兼容（含旧 HTML 重新解析）。阅读页复用为可选范围，未接入。
- 最终本地：npx tsc --noEmit 通过；npm run lint 无错误/警告；npx vitest run 361 文件通过/1 跳过，2933 测试通过/2 跳过；Next mock 生产构建通过。
- 新增针对性 Playwright：5/5 通过，320/390/768/1440px，真实 NodeView、宽度/键盘撤销、alt/删除撤销、查看器尺寸/关闭/焦点、明暗截图。
- 中间并行 build/tsc 曾因 .next/types 重生成而出现 TS6053；构建后独立重跑 tsc 已通过。中间定位问题的失败与修复未隐藏，最终结果如上。
- 本地截图：screenshots/；日志：/tmp/organize-image-{vitest,build,e2e}.log（不提交）。

- 实现提交：d16e9ee（13 文件；707 新增/109 删除），仅提交代码/测试和 UI 责任地图。PROGRESS/TASK/截图/日志均未提交。

## PR / CI

- PR：#481 https://github.com/joyworkon/Organize/pull/481
- 分支提交：d16e9ee0b51738a94479fdb576fb4abe676b07fe。
- CI run：39427232406；verify / db-test / sw-e2e 已通过，e2e-test / collab-e2e 运行中。
- gh pr checks --watch 一次 TLS bad record MAC 断连，已重新连接；不是 CI 失败。
- 未在创建 PR 后推送任何文档/PROGRESS 提交。

## 完成报告（2026-10-20）

### 用户可感知的变化

- 图片选中/键盘选中后显示紧凑工具栏：自适应/50%/75%/100%、alt 编辑、替换、查看大图、复制链接、打开/下载原图、删除。
- 双侧调宽手柄、方向键 ±16px / Shift ±64px、Home/End；拖动显示百分比和像素，取消不保存。修改与删除均可通过现有撤销键恢复，手柄或工具栏聚焦时也支持撤销。
- 大图查看：深色全屏层、滚轮/按钮缩放、拖动平移、双击适应/100%、双指缩放；Esc/遮罩关闭后回焦点，底部显示 alt。
- 查看者/只读仅显示查阅按钮，单击可查看大图；动态降权会立即移除编辑入口，异步上传结束再次复查权限。
- 小屏工具栏横滚、触控尺寸至少 44px，查看器按钮可换行；已有图片文档 JSON/HTML 保持不变。

### 改动文件

- `apps/web/app/globals.css`
- `apps/web/components/editor/block-interaction.ts`
- `apps/web/components/editor/extensions/media-blocks.test.ts`
- `apps/web/components/editor/extensions/resizable-image.test.tsx`
- `apps/web/components/editor/extensions/resizable-image.tsx`
- `apps/web/components/editor/image-geometry.test.ts`
- `apps/web/components/editor/image-geometry.ts`
- `apps/web/components/editor/image-toolbar.tsx`
- `apps/web/components/editor/use-editor-upload.ts`
- `apps/web/components/ui/image-viewer.test.tsx`
- `apps/web/components/ui/image-viewer.tsx`
- `apps/web/e2e/note-image-controls.spec.ts`
- `docs/ui-change-guide.md`

### 验证结果

- `apps/web`: `npx tsc --noEmit` 通过。
- `npm run lint` 通过，无 ESLint 警告/错误（Next lint 自身打印弃用提示）。
- `npx vitest run`：361 文件通过 / 1 跳过；2933 测试通过 / 2 跳过；新增 20 项测试。
- Next mock 生产构建通过。
- `npx playwright test e2e/note-image-controls.spec.ts`：5/5 通过（320/390/768/1440px、明暗模式、实际控件命中/尺寸/颜色、修改及删除撤销、查看器关闭与回焦点）。
- CI run 39427232406 五项全部通过：verify 3m46s / db-test 2m36s / e2e-test 9m14s / sw-e2e 3m43s / collab-e2e 10m24s。
- CI 常规 E2E：126 passed / 22 skipped；协作 E2E 门禁通过。阶段性 TLS/HTTP 499 查询断连已重连，不影响 CI 结果。

### PR 与仓库状态

- PR #481：https://github.com/joyworkon/Organize/pull/481 ，已于 2026-10-20T13:15:49Z squash 合并。
- 分支实现提交：`d16e9ee0b51738a94479fdb576fb4abe676b07fe`。
- 合并提交：`2c3120e0dfa0910c0b4b3b8c3f3b9a1ff93edf82`。
- 已回到 master；合并过程自动删除本地与远程特性分支，随后再次执行 master checkout / pull --ff-only 确认同步。
- 本次代码无未提交改动；开始时已有的 docs/handoff 改动与未跟踪文件均保留。此次 PROGRESS / TASK / PROMPT / 截图 / 日志仅本地，未提交；创建 PR 后没有推送仅文档提交。

### 遗留与边界

- **对齐未提供**：TipTap 默认 null 的新增属性也会改变旧图片 getJSON；遵循 TASK A 的显式回退条款，放弃 align，PR 已说明。schema、blockId、revision、保存队列、角色 RPC、ydoc 保存顺序均未改动。
- 阅读页图片接入为可选范围，本次未接入。
- 没有已知阻塞问题；双指缩放为组件 PointerEvent 测试覆盖，未做实体手机手势验证。
- 所用模型：GPT-6（Codex；环境未提供更细型号）；五小时/周额度无可查询工具，仍为未知，未收到 usage/rate limit。
- 本地证据位于 `screenshots/`、`vitest.log`、`build.log`、`e2e.log`、`ci-checks.log`；临时调试日志在 `/tmp/organize-image-*`，不属于提交内容。
