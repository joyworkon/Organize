# 进度

- 基线 master f0f2bdf，已 pull --ff-only，分支 feat/notes-synced-block-unlink-copy。
- 已 stash -u 并恢复所有原有 handoff 文件；仅显式暂存本任务源码/测试。
- 已读 TASK、AGENTS、DESIGN、UI 地图、笔记页面规格、同步与粘贴路径。
- 额度工具不可用，五小时/周剩余额度未知。

## 设计决策
- 剪贴板采用 `organize-synced-block:v1:<UUID>` 纯文本 token；无外部依赖，不携带不可信文档 JSON，粘贴后挂载 GET 原源。
- 粘贴只接管可编辑、折叠光标的空白普通段落；排除代码、公式、选区、强制首段等路径；其余原样粘贴。
- unlink 复用内部 Fragment 单事务就地 unwrap，保留嵌套、marks、id，不 DELETE；undo 可恢复。
- 防御迟到同步响应：替换前校验 syncedBlock 类型与 syncedId，避免解除后误改普通正文。

## 实现与验证
- 顶栏复制/解除、菜单解除与「插入引用副本」、空白段粘贴接入完成。
- 新增动作单测、权限组件测、块菜单测；全部同步相关单测通过。
- 全量 Vitest 首轮：427 files passed / 1 skipped，3624 passed / 2 skipped（后续补了菜单和协作撤销用例，最终结果待更新）。
- tsc、零警告 lint、mock 生产构建已通过。
- 原 URL 粘贴 e2e 三条通过。
- 浏览器新用例首轮发现 mock 同步块创建生成 `synced_blocks-...`，与真实 UUID 合同不符，导致严格引用验证拒绝；已将该 mock handler 新建 id 改为 UUID 并加契约断言（不改 blockId 策略）。
- 新增 Yjs 本地协作编辑器测试，证实 closeHistory 不隔离 Yjs capture window；动作 dispatch 前后调用现有 UndoManager.stopCapturing，保持单文档事务，不改 ydoc 读写顺序。该回归现已通过。
- 本地 Docker 无运行容器、Supabase 栈未启动；真实 synced-block 七条回归依赖 CI collab-e2e。
- 最终 Vitest：427 files passed / 1 skipped，3626 passed / 2 skipped。
- 最终 tsc、零警告 lint、mock 生产构建通过。
- 新引用 e2e 390/1440px 两条 + 原 URL 粘贴三条：5 passed（10.1s），原生剪贴板读写/粘贴、同源 ID、POST=1、无 DELETE、unlink/undo、内部 blockId 和粗体保留均通过。
- 浏览器 fixture 改用 Tiptap 公共 API 定位空段落光标（空白点击同时触发原块框选，DOM 光标不等于编辑器选区）；按钮、输入、原生剪贴板、撤销仍走真实交互。
- 已人工查看手机浅色、桌面暗色截图；补齐动作文字前景对比与标题图标同行。

## 交接（2026-10-22 ~08:43 北京时间）
- Codex 撞 usage limit，约北京时间 12:06 恢复。
- 已推分支；PR #515 已开，等 CI。
- 改派 ZCode 盯 CI + squash 合并（见 PROMPT-FINISH.md / HANDOFF.md）。

## 已合并（2026-10-22 ~09:00 北京时间）
- PR #515 squash 合并；CI 五项全绿。
- Codex 撞额度后由看护完成 push/PR/merge；约北京时间 12:06 Codex 恢复。
