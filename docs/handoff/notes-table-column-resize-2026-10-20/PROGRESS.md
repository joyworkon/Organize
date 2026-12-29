# 笔记表格列宽调整执行记录

## 基线与勘察（2026-10-21）
- 工作区 `/Users/k/Documents/ZCode/Organize`；master 已 `git pull --ff-only`，HEAD `7b2377617522f16b4d1fef8a4ec4ed336d75854f`（#496）。分支 `feat/notes-table-column-resize`。
- 原有未提交内容均为其它 handoff 文档，切换未受阻，没有 stash；保留原状，仅显式暂存本任务源码/测试。
- 已读取 TASK、DESIGN、page-specs、migration-plan、ui-change-guide，以及 direct-controls 的几何/行高/捕获/预览/取消完整路径、table-style 的 colwidth/行高/均分、table-controls 均分入口及现有相关测试。
- 行高采用独立 style + 唯一 table class 预览，不改文档；pointerup 单次事务提交；Esc/pointercancel/blur/unmount 清理。列边界 Plus 在顶部，列 grip 位于表上方，可将列 resize 放在正文右缘，互不覆盖。
- TableMap 可定位合并单元格的列槽与 rowspan；必须去重 cell pos、只遍历当前表直接单元格，避免嵌套表污染。
- 现有 fit 表 CSS 的 width:100% !important 会覆盖 TableView 计算的 width。自定义宽度需释放该强制规则，并在首次改宽时把当前列几何作为缺省宽度一并写入已有 colwidth，保证相邻列稳定、预览与刷新一致。

## 设计决策
- 共用 resize 交互生命周期，列使用 clientX / col-resize；最小宽度 48px，方向键每次 4px。
- 预览只改独立 CSS（包含 colgroup 各列和表总宽），commit 才写既有 colwidth；不改 JSON 字段、保存协议或 editor 实例。
- 列宽 API 默认只更新指定列；UI 传当前几何作为缺失宽度回填，所有相关 cell 在同一事务更新，合并列按 TableMap 偏移写槽。
- 12px 竖直热区，聚焦/选中表格即存在，触屏无需 hover；保持既有控件与选择器。
- 保留平均分布列宽；可选 E 暂不实现，避免双击与连续 pointer 提交语义冲突。
- 无可用额度查询工具，五小时和周额度未知。实际模型需最终如实报告；工具未提供运行时模型查询接口。

## 实施与验证
实现、验证及合并均已完成；详细结果见下方完成报告。

### 本地阶段完成
- 实现 A/B/C/D/F/G；E（双击恢复）为可选项，未实现。
- API 处理 colspan、rowspan、null/坏 colwidth、嵌套表隔离、索引/非有限数容错；UI 测量回填其它列，首次拖动为单事务。完整宽度用派生 DOM 属性释放 fit/fullscreen 的强制宽度，不增加持久化字段。
- 共用行列 resize 生命周期，独立 CSS 预览不触发保存；Esc、pointercancel、blur、unmount 清理，文档替换或只读降级后不提交旧手势。
- `apps/web` 下 `npx tsc --noEmit` 通过；`npm run lint` 通过（0 warnings/errors）；`npx vitest run`：397 文件通过/1 跳过，3327 测试通过/2 跳过（相关两个文件 59 测试，新增 15）。已有测试 stderr 警告不计作失败。
- 新增 Playwright `e2e/note-table-column-resize.spec.ts`：4/4 通过，390/1440 × 普通/合并表格，真实鼠标与 CDP touch 输入、中间/最右缘改宽、Esc 还原、键盘±4、平均分布后再改宽、刷新并恢复本地 JSON 草稿、表格容器宽度边界。
- 本地 Next dev 使用 3300；临时 Playwright 配置已删除；截图保存于本目录 screenshots/（浅色手机/桌面及暗色桌面），只留本地。
- 修正过测试预期：ProseMirror 会自动统一同列历史宽度；离线刷新按既有合同显示草稿恢复弹窗，必须显式恢复。本地相关单测及浏览器验证均在修正后通过。
- 已知既有问题：手机浮动表格工具栏可能宽于视口；本次未改该工具栏布局，只验证列宽和 tableWrapper 边界。未作 iOS/Android 真机验证；未声称本地 mock 是真实后端持久化验收，真实保存链路由 CI collab 回归。
- 没有可用用量/额度工具，剩余五小时/周额度未知。运行时没有暴露可核验的精确模型 ID；不能把用户预期 `gpt-6.1-sol` 当成实际型号证据。

### PR 阶段
- 源码提交：`3e2e05e`（6 个文件，未包含任何 handoff 文档/截图）。已推送功能分支。
- PR：https://github.com/joyworkon/Organize/pull/497
- 已启动 `gh pr checks 497 --watch`；等待 verify/db-test/e2e-test/sw-e2e/collab-e2e 全绿后合并。开 PR 后不会推仅文档改动。
- 自建 3300 dev 进程已停止，端口无监听；未操作 3000/3200 进程。

## 完成报告（2026-10-21）

任务已完成并合并。

### 用户能感受到的变化
- 表格各列右缘（含最右列、合并单元格内部逻辑列边界）可以拖动调整宽度，实时预览，松手保存。
- 左右方向键每次调整 4px，最小 48px；Esc/取消/失焦还原预览，不产生中间保存。
- 手机触控 12px 热区可用，选中/聚焦表格即可操作；顶部插列、列重排和原平均分布入口保留。
- 均分后可再次拖动自定义列宽；原 JSON 的 colwidth 持久化与恢复保持一致。

### 改动文件
1. `apps/web/components/editor/table-direct-controls.tsx`：对称行列 resize、几何、清理及键盘。
2. `apps/web/components/editor/extensions/table-style.ts`：列宽 API、最小值与派生固定宽度渲染标记。
3. `apps/web/app/globals.css`：竖直热区、主题竖线与固定列布局规则。
4. `apps/web/components/editor/table-direct-controls.test.tsx`：组件交互与取消/只读/替换文档测试。
5. `apps/web/components/editor/extensions/table-style.test.ts`：普通/合并/坏数据/越界/持久化/均分测试。
6. `apps/web/e2e/note-table-column-resize.spec.ts`：普通/合并表格的桌面与触控全链验证。

### 验证与合并
- 本地 typecheck：通过；lint：0 warnings/errors。
- 全量 Vitest：3327 passed / 2 skipped；相关两文件共 59 passed，新增 15 项。
- 新增浏览器 E2E：4 passed（390/1440 × 普通/合并），截图5张已自查且保留本地。
- PR：[#497](https://github.com/joyworkon/Organize/pull/497)。源码提交 `3e2e05ee90eda85a4a3cca6b7c419b47c9aee0e5`。
- CI [39543280818](https://github.com/joyworkon/Organize/actions/runs/39543280818)：verify / db-test / e2e-test / sw-e2e / collab-e2e 全部 SUCCESS 后才执行 squash merge；查询曾有临时 TLS/EOF 错误，重试后拿到完整成功结果。
- 合并时间：2026-10-21 04:29:59 UTC。
- 合并提交：`d51d0c6bceede0435b974b86a017a5af72da6886`。
- 已切回 master 并 `git pull --ff-only`；本地和远程功能分支已删除。无本任务未提交源码；原有 handoff 改动完整保留，无需 stash。
- TASK.md / PROMPT.md / PROGRESS.md 与截图只留本地；开 PR 后没有追加提交。自建 3300 服务已关闭，3000/3200 未操作。

### 模型与剩余边界
- 实际执行身份：Codex，系统声明为 GPT-6 系列。运行时没有提供精确模型 ID；专用工具及 CODEX_MODEL / OPENAI_MODEL / MODEL / CHATGPT_MODEL 环境变量均未暴露型号，**无法核验实际子型号是否为预期的 gpt-6.1-sol**，不作猜测。
- 五小时与周额度均未知（无额度查询工具），未遇 usage/rate limit。
- 可选 E（双击恢复）未实现。
- 手机原有浮动表格工具栏可能超出窄屏，未在本任务扩展修改；列 resize/tableWrapper 窄屏边界通过测试。
- 未做 iOS/Android 真机验证；本地刷新验证使用现有离线草稿恢复合同，真实后端保存/协作现有套件在 CI 通过。
- 无阻塞遗留项。
