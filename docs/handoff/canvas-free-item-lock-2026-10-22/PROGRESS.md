# 执行进度

- [x] 完整读取 TASK 与指定设计/实现文件，fetch 最新 master，建立 feat/canvas-free-item-lock。
- 基线 HEAD：8bc70c4e0f5d6d15121cf95b81f8ff2768e54f81。
- 现有大量 docs/handoff 修改/未跟踪资料原样保留；本目录文件只留本地。
- 额度：工具清单无五小时/周额度查询能力，两窗口剩余未知。
- 模型要求：gpt-6.1-sol。

## 决策

- locked?: boolean，schemaVersion 仍为 2；命令纯函数，沿用历史和保存链。
- 只锁几何：x/y/width/shape.height 和移入区块。允许内容/样式、图层、复制和删除。
- 多选含任一锁定项：整组移动、缩放、nudge、对齐/分布均拒绝。
- 批量入口：全锁时解锁所选，否则锁定所选（已有锁不变）；混合选区可先锁定全部，再一次解锁全部。
- 不增加可选快捷键，以避免与现有键位冲突。
- 现有图标出口只有 LockKeyhole，没有 Lock/Unlock；用 LockKeyhole as Lock 复用现有设计资产，文字明确当前动作。
- 实际拖动入口为 canvas-free-item.tsx；use-canvas-pointer.ts 负责结构模块/框选，读取核验后无需改它。

## 待办

- [x] 实现与单测
- [x] tsc / lint / 全量 Vitest
- [x] 新增及相关 e2e
- [ ] 提交 / PR / CI 五项全绿
- [ ] 已合并（仅实际合并后勾选）

## 验证记录

- `npx tsc --noEmit` 通过。
- `npx next lint --dir lib --dir components --dir app --max-warnings 0` 通过，零警告。
- `npx vitest run`：438 passed / 1 skipped 文件，3750 passed / 2 skipped 用例。
- mock `npx next build` 通过。
- 首轮相关 e2e：21 passed / 1 failed；失败是新增测试将画布列表按钮误写为链接选择器，已修正为现有 `.canvas-list-open` 按内容查找；正在复跑新增两条。原有 20 条拖移/缩放/形状/快捷键回归全过。
- 已目视检查多选锁定截图：禁用对齐/分布，有锁定说明和解锁所选，无遮挡。
- mock 刷新会清空后端内存：浏览器验收采用离开列表后重新打开，从保存的 API 文档加载；单测另覆盖 JSON 序列化/反序列化。真实 Supabase 实机刷新未验证。
- 日志在 /tmp/organize-free-lock-{tsc,lint,vitest,build,e2e,e2e-new}.log；图片/trace 在 apps/web/test-results（忽略产物）。

- 新增 e2e 修正选择器后 `2 passed (5.9s)`；原有 20 条回归通过，合计目标 22 条均已通过。单选/多选截图均已目视核验。
- 暂存文件仅 apps/web 下 18 个任务源码/测试/CSS；未暂存 handoff。

## PR

- 提交：e74a9c238148ca99a506f2a673359236b5ebcb38。
- PR：https://github.com/joyworkon/Organize/pull/521（OPEN）。
- CI run：39734659688，verify / db-test / e2e-test / sw-e2e / collab-e2e 均 pending，`gh pr checks --watch --interval 30` 监听中。
- 尚未合并，不勾已合并。

- CI：db-test success；verify 构建中、e2e-test 已开始 Playwright、sw-e2e/collab-e2e 构建中。watch 曾因 GitHub GraphQL EOF 退出，重启 watch，不影响 CI run。

- CI：verify / db-test / sw-e2e 均 success，collab-e2e 与 e2e-test 正在运行浏览器测试。watch 再遇 TLS handshake timeout，重新启动；run view 查询正常。
