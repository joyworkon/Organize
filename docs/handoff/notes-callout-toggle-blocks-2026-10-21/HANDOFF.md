# HANDOFF（2026-10-21 17:18 北京时间 / 05:18 EDT）

- ZCode GLM-5.3（PID 10297）做 `notes-callout-toggle-blocks` 时于 **17:14 北京时间** 撞 5 小时上限（429 / 1308），进程已退出，**未提交、无 PR**。
- 限额重置时间（日志原文）：**2026-10-21 19:20:49**（北京时间）。重置后用同一 ZCode GLM-5.3 续跑，**不要改派 Codex**（Kode 今天暂停用 Codex）、也不必改派 Kimi（短时 5 小时窗，非 ~3%/长期不可用）。
- 分支：`feat/notes-callout-toggle-blocks`（自 master@72cc5d5）。工作区未提交成果请保留，勿 `reset`/`checkout` 丢弃。

## 已落地（工作区，未提交）

修改：
- `apps/web/components/editor/extensions/callout.tsx`（图标 Popover + 搜索/方向键/移除图标 + tone）
- `apps/web/app/globals.css`（图标按钮、popover、data-tone、details 三角聚焦环等）
- `apps/web/components/editor/block-action-menu.tsx`（颜色 flyout「标注色调」）
- `apps/web/components/editor/editor-extensions.ts`（接入 `OrganizeDetails` + `DetailsKeyboard`）
- `apps/web/lib/export/tiptap-to-html.ts` / `tiptap-to-md.ts`（tone / 空图标兼容）

新增：
- `apps/web/components/editor/extensions/details-keyboard.ts` + `details-keyboard.test.ts`
- `apps/web/components/editor/extensions/callout.test.ts`
- `apps/web/lib/editor/callout-icons.ts` + `callout-icons.test.ts`
- `apps/web/e2e/notes-callout-toggle.spec.ts`

注意：`docs/handoff/` 下大量旧 PROGRESS/未跟踪目录是历史遗留，**提交时不要纳入**；只提交本任务相关 `apps/web` 文件。

## 剩余

1. 核对实现是否覆盖 TASK.md 验收（callout 键盘/触屏、tone、移除图标；折叠块 Mod+Enter、aria-expanded、收起时 Enter 新建同级、空 summary Backspace 解包）。
2. 跑本地 `tsc` / `lint` / `vitest` 全量 + 相关 e2e（`notes-callout-toggle.spec.ts`）。
3. 提交（仅本任务文件）→ 开 PR → CI 五项（verify、db-test、e2e-test、sw-e2e、collab-e2e）全绿后 squash 合并 → 切回 master 并 pull（被未提交文件挡住先 stash 再恢复）。
4. 不 force push、不直推 master、不杀 3000/3200、不覆盖 clone；开 PR 后不推只改文档/PROGRESS 的提交；PROGRESS.md 只留本地。


## 最终完成状态（2026-10-21，续做已完成）

此节覆盖上方早期的「未提交/剩余」状态。

- 已核对并完成 TASK；本地 tsc、lint、全量 Vitest（404文件/3388用例通过，1文件/2用例既有跳过）、生产构建、相关生产 E2E（7项）全部通过，退出码均为0。
- 本任务只提交13个 apps/web 代码/测试文件，提交 7642e1ad9477cec3d4dc64616052c1880d6e74e4。
- PR #500：https://github.com/joyworkon/Organize/pull/500；CI run 39587515943 五项 verify、db-test、e2e-test、sw-e2e、collab-e2e 全部成功后 squash 合并。
- 合并提交与当前 master HEAD：d60fff4f312b23df38f5e0d753c6cbf54ceabe79；已切 master 并 pull；特性分支本地/远程已删除。
- 工作区 apps/web 干净；历史 docs/handoff 本地改动和未跟踪文件均保留，切分支前后状态清单一致，无需 stash；此 HANDOFF/PROGRESS 更新只留本地。
- 核心核验：旧 JSON 序列化不补默认 tone，旧 HTML 属性不变，Yjs 色调/恢复默认同步；只读撤权关闭弹层；快速重开焦点；390px 触屏深浅色；块转换保正文/ID；Details 快捷键/Tab/Enter/Backspace。
- 未完成项/已知阻塞：无。临时验证日志与复现脚本在 /tmp/organize-callout-*；未纳入提交；3100 自建服务已退出，未操作3000/3200。
- 模型：GPT-6（当前会话），未启动额外 Codex CLI/进程或子 Agent。无额度查询工具，五小时/周剩余未知。
