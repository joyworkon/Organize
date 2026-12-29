# Progress — notes file attachment toolbar

- [x] 阅读 AGENTS / DESIGN / ui-change-guide / page-specs 笔记编辑合同与 TASK；核对图片、代码工具栏与上传模式。
- [x] 从 origin/master 6a43561 创建 feat/notes-file-attachment-toolbar；原有 handoff 本地改动保留。
- [x] 实现与测试
- [x] 本地验证
- [x] PR / CI 五项通过
- [x] 已合并（2026-10-22，PR #518 squash）

## 设计决策
- body portal / fixed 定位复用图片工具栏样式，焦点与 Popover 交互延续代码工具栏模式。
- 替换选择单文件，图片转换为 image；附件上传失败保留旧块；异步结束核对编辑器、权限和原节点。
- 斜杠附件与既有 insertFiles 共用上传与插入，空段落替换；嵌套允许 block 时原位插入，放不下沿用文末兜底，不预建空附件。
- 不改 schema / blockId / 保存 / 协作，不增加依赖。
- 无可用五小时/周额度查询工具，额度未知。

## 验证（进行中）
- tsc --noEmit 通过；next lint --dir lib --dir components --dir app --max-warnings 0 通过。
- vitest 全量：434 passed / 1 skipped，3683 passed / 2 skipped（既有 jsdom window.focus 日志，不影响通过）。
- mock 生产构建 next build 通过。
- 附件/上传/纯函数/命令上下文/附件面板/media-blocks 定向 47 tests 通过。
- Chromium 新附件 E2E：390px 已通过；1440px 与图片/斜杠回归运行中。
- 仅 apps/web 任务源码与测试待提交；handoff 保留本地。

- 首轮 E2E：新附件 390px 与既有图片/斜杠 6 条通过；1440px 在 rename 后快速打开删除菜单时发现 Radix 延后 close autofocus 打断新菜单。已在工具栏按当前 overlay 归属过滤迟到关闭回调，重跑中。

- 修复 overlay 归属校验后新附件 Chromium E2E 2/2（390/1440）通过；图片/斜杠回归 6/6 通过。
- 最终 tsc/lint 全通过；最终全量 Vitest 3683 passed / 2 skipped。
- 浅/暗截图已视觉检查，留本目录 screenshots/（不提交）；手机宽度为模拟，未宣称真机。
- 文件卡片改为单击选择，双击/工具栏打开；保持媒体 controls。

## PR
- PR: https://github.com/joyworkon/Organize/pull/518
- 分支提交：ed67e39（12 个源码/测试文件，无 handoff/docs）。
- gh pr checks --watch 等待五项 CI，尚未合并。

## 完成
- 五项 CI 全绿：verify 4m22s / db-test 2m40s / e2e-test 13m41s / sw-e2e 4m8s / collab-e2e 10m55s。
- PR #518 已于 2026-10-22T04:48:11Z squash 合并。
- master HEAD: 01b3caa11a2e8473385888d905a42bf164c47566；已回 master 并 git pull origin master。
- 远程及本地特性分支已删除；源码无未提交改动。原有 handoff 改动和本目录 PROGRESS/截图保留本地，未提交。
- 未完成任务：无。验证边界：真实 iOS/Android 设备未测；跨域下载失败按设计提示通过打开保存。
- 模型：gpt-6.1-sol。
