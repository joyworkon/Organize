# 构思画布列表改版进度

## 基线与约束
- 仓库 /Users/k/Documents/ZCode/Organize，master c618c1c（#491），已 git pull --ff-only；分支 feat/canvas-list-thumbnails-search。
- 初始工作区有大量其他任务本地交接资料，原样保留，不纳入提交；本任务 TASK/PROMPT/PROGRESS 只留本地。
- 不触碰编辑页、文档结构、blockId、CAS/revision、保存队列、权限/RPC、schema/migration。
- 无可用五小时/周额度查询工具，额度未知。

## 勘察与设计决策
- 列表现为纯标题/时间和三个散操作；list-load 失败保留快照、首屏错误和重试合同必须保留。
- GET 查询当前用户最近 200 条；响应只扩展 summary，服务端读取 content 后显式投影 DTO，绝不把 content/revision/user_id 回传；mock 使用同一投影函数。
- 复用 computeScene 的版面/区域/块/自由项几何，文本服务端估高、图片沿用自然比例；contentBounds/layoutMinimap/worldToMinimap 等比归一化到 16:10；最多 40 个图形，摘要最多 80 Unicode 字符。图片只绘占位，不加载 URL。
- 卡片使用独立打开按钮覆盖整个内容区域、菜单作为兄弟控件，避免嵌套交互；保留 .canvas-list-card/.canvas-list-open 选择器；Radix DropdownMenu 危险项分隔置末。
- 沿用 timeLabel 格式。PageHeader/PageSearch 统一页头；排序用共享 DropdownMenuRadioGroup，localStorage 失败不影响使用。
- 垃圾箱已有 mutateTrash('canvas_document', ids, 'restore')，成功 affected>0 才报告恢复；失败 toast 明确反馈。
- EmptyState 复用共享组件。已搜索确认仓库无共享 Skeleton 组件，使用现有骨架惯例（muted + animate-pulse/motion-reduce），不引入 UI 库。
- 规格/责任层：DESIGN.md、page-specs /canvas 行、migration-plan 的统一性/视觉/状态矩阵、tokens.json、ui-change-guide；改动仅 L2 列表组件与 L4 列表路由，样式限 .canvas-list-*。
- 已读 repository/list-load/model/minimap/layout、真实/Mock canvases、trash API/client、共享 DropdownMenu/EmptyState/Button、笔记/阅读卡片菜单及现有 canvas 单测/e2e；现有删除 e2e 需切到菜单选择项。

## 验证
待实现与运行。

## 已实现
- A–F 均已接线：真实内容 SVG/图片占位、紧凑 summary、计数和首段摘要、搜索/排序偏好、统一菜单/删除撤销、16:10 卡片骨架、手机单列/桌面网格。
- 元数据缺 summary 时用「暂无预览/内容摘要暂不可用/打开画布查看内容」，不假定旧文档为空。
- 现有页面加载失败诚实提示与旧快照保留；新增读取详情失败 toast。
- API 与 mock 共用显式 DTO 白名单；服务端需要读取 content 计算摘要，但网络返回只含 metadata + summary。
- 新增 15 项 Vitest（summary 6、page 6、API 2、mock 1）及 390/1440 两项浏览器用例；原删除 e2e 同步菜单选择器。

## 实际验证（提交前阶段）
- apps/web `npx tsc --noEmit`：通过。
- apps/web `npm run lint`：通过，无 ESLint warnings/errors（Next lint 弃用提示属工具自身）。
- apps/web `npx vitest run`：389 文件通过、1 文件跳过；3218 项通过、2 项跳过。现存 window.focus jsdom 未实现/故意失败输入的 SW 日志仍有输出，未导致测试失败。
- 3301 本地预览：390/1440 两项新增 Playwright 用例通过；确认手机单列/桌面三列、无横溢出、不请求图片原 URL、搜索/排序/菜单删除/撤销/Enter 打开。
- 预览首次自建服务使用 node -e 被 Next worker 继承引发端口冲突，已改临时 CJS 服务脚本解决；首次失败非功能通过记录。仅终止本人创建的进程，未触碰 3000/3200。
- 根目录误运行的 npx tsc/vitest 未发现应用工具，已在 apps/web 正确执行；不作为有效验证。
- 正在补跑原垃圾箱恢复浏览器测试与最终验证。

## 最终提交前验收
- 再次运行 apps/web `npx tsc --noEmit`、`npm run lint` 全过；`npx vitest run` 再次 3218 passed / 2 skipped（389 passed / 1 skipped 文件）。
- Playwright 最终 3 passed：新增 390/1440 列表全流程 2 项 + 原垃圾箱删除恢复 1 项。
- 已查看真实页面 390/1440 浅色及桌面暗色截图，主题过渡截图用 animations: disabled 等待稳定；没有布局溢出、桌面三列/手机单列。截图复制到本目录 screenshots/，只留本地。
- 未做真机验证；文本缩略几何使用估高，不声称与编辑器 DOM 测量逐像素一致。

## PR / CI
- 代码提交 c477e0e（14 文件），已推送 feat/canvas-list-thumbnails-search。
- PR #492: https://github.com/joyworkon/Organize/pull/492
- 已开始 gh pr checks 492 --watch，等待 verify / db-test / e2e-test / sw-e2e / collab-e2e 五项。
- 3301 预览服务已关闭（lsof 无监听）；未操作 3000/3200。
- 开 PR 后不推仅文档/PROGRESS 提交；TASK/PROMPT/PROGRESS/截图未提交。

## 改动文件（均属于 c477e0e）
- apps/web/app/(main)/canvas/page.tsx：页头搜索/排序、状态骨架、菜单接线、删除撤销。
- apps/web/components/canvas/canvas-list-card.tsx、canvas-list-thumbnail.tsx：卡片与真实几何 SVG。
- apps/web/lib/canvas/list-summary.ts：限量摘要及显式 DTO；repository.ts：兼容可选 summary。
- apps/web/app/api/canvases/route.ts、lib/mock/api-shim.ts：真实/mock 列表响应一致。
- apps/web/app/globals.css：仅画布列表局部样式。
- apps/web/lib/canvas/list-summary.test.ts、components/canvas/canvas-list-page.test.tsx、app/api/canvases/route.test.ts、lib/mock/api-shim.test.ts：新增 15 项验证。
- apps/web/e2e/canvas-list.spec.ts、canvas.spec.ts：新增两尺寸流程、原删除入口改菜单。

## 模型记录
- 实际执行者为 Codex；系统仅声明基于 GPT-6，当前运行时没有可核验的精确模型 ID，无法确认用户预期的 gpt-6.1-sol 后缀。未启用子 Agent，也没有主动切换模型。

## 完成报告（2026-10-20）

### 用户能感受到的变化
- 每张画布显示真实版面/区域/块/自由项的 16:10 内容缩略图；图片显示图标占位，列表不加载原图；空画布/旧响应有各自占位。
- 标题下显示版面与块数、首段文字摘要和原有格式修改时间；可按标题/摘要即时搜索、清除无结果搜索，并记住三种排序。
- 「…」菜单统一打开/重命名/副本/移入垃圾箱；整张卡片和 Enter 可打开；删除 toast 可撤销。
- 加载改卡片骨架，保留首屏失败/旧快照重试/空库/搜索无结果的区别；390 单列、1440 三列，浅暗视觉已自查。

### 测试与 CI
- 本地：tsc / lint 通过；Vitest **3218 passed、2 skipped**（新增 15 项）；相关 Playwright **3 passed**。
- CI run https://github.com/joyworkon/Organize/actions/runs/39513641825 ：五项全部 SUCCESS 后才合并：verify（4m10s）、db-test（2m28s）、e2e-test（9m58s）、sw-e2e（4m12s）、collab-e2e（11m20s）。
- CI Web 单测 3218 passed / 2 skipped；collab-server 单测 24 passed；常规浏览器 139 passed / 22 skipped；协作浏览器 16 passed。
- gh pr checks --watch 遇到一次 TLS 网络中断，重新连接后成功等到全部绿，无 CI 失败，也未追加修复提交。

### PR / 仓库最终状态
- PR **#492** https://github.com/joyworkon/Organize/pull/492 ，已 squash 合并，时间 2026-10-20T23:25:50Z。
- 合并提交 **9bbba4216f7767f070335f6de746b703520d9cc6**。
- 当前分支 master，已显式 git checkout master + git pull --ff-only，与 origin/master 同步。
- feat/canvas-list-thumbnails-search 本地与远端分支均已删除。
- 代码 14 文件已全部提交；完整文件责任列表见上文。应用目录无未提交改动；最初已有交接资料原样保留。
- 本任务 TASK.md / PROMPT.md / PROGRESS.md 与 screenshots/ 均仅本地，未进入 PR；无开 PR 后仅文档提交。
- 预览服务 3301 已关闭；临时服务脚本/Playwright 配置/日志位于 /tmp/organize-canvas-list-*，截图已保留到本目录。预览实际生成默认 .next 忽略产物；此前期望的自定义 distDir 未产生目录。未关闭/杀死 3000/3200 进程。

### 所用模型
- Codex（系统声明基于 GPT-6；运行时未提供精确模型 ID，无法核验是否为预期 gpt-6.1-sol）。未启用子 Agent 或切换模型。

### 遗留问题与边界
- 无阻塞性遗留问题，任务 A–F 完成。
- 文本高度为缩略预估；列表摘要需服务端读取最近最多 200 条 content，响应仅紧凑 metadata + summary；未增加缓存/表结构/migration。
- 浏览器尺寸模拟不等于真机验收；未做 iOS/Android 真机测试。
- 五小时/周额度无查询工具，实际剩余额度未知；没有触发已知 usage/rate limit。
