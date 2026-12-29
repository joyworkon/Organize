# 进度

- 已完整读取任务书、AGENTS.md、DESIGN.md；已 stash -u → 同步 master → 建立 feat/notes-inline-page-link-picker → stash pop，原有 handoff 改动保留。
- 当前阶段：阅读编辑器触发、页面搜索、新建与测试合同。
- 额度：当前工具列表没有五小时/周额度查询工具，剩余比例未知。
- 所有 handoff 文件仅留本地，不提交。

## 实现阶段
- 新增 PageLinkTrigger + PageLinkMenu：正文中 [[ 标题搜索、最近编辑、键盘/鼠标选择、Esc 保留原文、加载/失败重试/无结果、新建笔记页面并插入。
- 插入复用普通 link mark 与 /notes/:id；只清除 stored link mark，保留刚插入的链接。斜杠“链接到页面”顶层/嵌套入口均可用。
- 使用会话 RLS 查询所有可访问笔记，无 owner 过滤；mock 补 ilike 的真实过滤与转义合同。
- 测试覆盖异步乱序、IME、只读、代码、创建失败重试/晚完成不误插入、链接识别。新增 mock 浏览器流程与真实后端刷新/反链用例。
- 首轮验证：tsc 通过；lint 零告警；Vitest 411 文件通过/1 跳过，3469 测试通过/2 跳过；新增两条 e2e 通过（后续新增代码块用例与编辑器隔离测试，待最终复核）。
- 构建通过；桌面浅/深色与手机截图保存在 apps/web/.tmp-e2e/page-link-*.png。初次 e2e 修正测试等待新笔记路由与移动端光标定位后通过，非产品缺陷。
- 当前阶段：最终相关回归、视觉复核、准备中文 PR。五小时/周额度仍未知（无查询工具）。

- 代码复核：新建入口创建独立笔记（复用 createNewNote），避免在他人共享可编辑笔记中把新页面设为他人父页面而违反现有同所有者层级约束。
- 最终变更已冻结；补充父页面真实标题（同样受 RLS 限制），以及内嵌编辑器事件隔离与晚到触发忽略。最终构建完成后运行相关浏览器回归，再提交代码。

## PR / CI
- 本地代码提交：9b99617ea9fc84e5782aeb18e3745ec00b760ab8（12 个代码/测试文件，无 handoff 文件）。
- PR：https://github.com/joyworkon/Organize/pull/506
- PR 创建请求回包遇到 TLS bad record MAC，但随后 gh pr view 确认服务端已创建成功，无重复创建。
- 最终本地验证：tsc 退出 0、lint 零警告、生产构建退出 0、Vitest 3471 通过/2 现有跳过，相关 Playwright 17 通过；改进深色截图等待主题稳定后新增三条 e2e 再次全过。
- CI run：39630183888，verify / db-test / e2e-test / sw-e2e / collab-e2e 均已启动；必须全部成功后才 squash merge。
- CI 阶段更新：db-test、verify 已成功；e2e-test、sw-e2e、collab-e2e 已进入浏览器测试阶段，尚未合并。

## CI 首轮失败与定位
- 首轮 run 39630183888：verify/db-test/e2e-test/sw-e2e 绿；collab-e2e 16 过、仅新增用例失败。
- 失败点：插入前后新建笔记仍有初始化/标题保存交错；测试看到的“已保存”只证实了空正文标题快照，刷新时没有链接。
- CI trace 经本地最小提取核对：来源两次保存 p_content 均为空段落；未修改正文 JSON / 角色 / revision / 保存队列 / ydoc 顺序。原始 trace 含会话材料，仅放 /tmp，不复制到交接目录。
- 启动原本未运行的 Docker Desktop 与本地 Supabase；独立 Web 3105、collab 1425 复现，未操作 3000/3200 端口进程。旧测试本地重复三次均未稳定通过。
- 测试修正：先等待当前来源笔记标题 RPC 成功后再输入；插入后必须观察到当前来源保存请求正文包含目标 href，不能拿标题保存状态代替正文保存。修正后真实后端连续 3 次通过（27.3s），含刷新、跳转与反链断言。
- 补充完整生产扩展 + Yjs 编码/重建单测，证明用户事务快照含链接、协作文档重建后链接仍在。未改变生产保存合同。
- 未扩展本任务去改既有新建笔记协作初始化窗口；测试明确等待当前来源准备完成，保留此观测供后续初始化专项参考。
- 测试修正提交：a07d264eccfc6cc227a0d75e4a5271f851e23329，仅新增协作单测并加强真实反链 e2e；无生产保存逻辑变化，无 handoff 提交。
- 修正后本地：tsc/lint 通过；Vitest 412 文件通过/1 现有跳过，3472 测试通过/2 现有跳过；真实反链 e2e --repeat-each 3 全过。
- 第二轮 CI run：39634337378，HEAD a07d264；等待五项全部成功再合并。
- 调试收尾：3105/1425 已停止；supabase stop 正常退出（未用 --no-backup，保留本地数据）；临时调试脚本移到 /tmp/organize-page-link-debug-tools。源码无 DEBUG-page-link 日志。代码区无未提交改动，所有未提交内容仍仅为 handoff。
- 第二轮 CI 阶段：verify、db-test、sw-e2e 已成功；e2e-test / collab-e2e 仍在运行。
- 额度窗口仍未知；没有可用的五小时或周额度查询工具。

## 第二轮 CI 与生产模式补充验证
- 第二轮 run 39634337378：仍只有新增 collab-e2e 用例失败，这次在 Enter 后没有找到目标链接；其余四项通过。此前开发模式三次通过不能代表生产模式，继续定位，未合并。
- 本地切为标准 next build + next start（真实 Supabase、WS 1425、Web 3105）验证。将功能验收放在已播种并确认内容已加载的来源笔记；显式取消旧链接、替换为纯文本、确认旧 href 已消失后再 [[ 搜索插入，分别观察含链接正文保存、刷新、跳转与反链。生产模式连续 3 次通过（12.1s）。
- 新建空笔记的协作初始化仍存在时序观测，未在本任务改动其保存/播种链；前一版 e2e 混入了该初始化场景。现在真实 e2e 聚焦已加载笔记的页面链接功能，未降低保存/刷新/反链断言。
- 代码复核另发现标题末尾 Enter 原本会被 createBlockKeydownHandlers 提前消费（此前纯扩展测试未覆盖父级 handler）。新增 onOpenChange 协调页面选择器与原键盘处理器；菜单打开时标题 Enter/方向键优先交给选择器。组件回归已过，浏览器首条场景改为 h2 内输入 [[ 以验证真实入口。
- 正在最终 mock 生产构建与全量本地验证，随后推送本轮功能修正与测试（无文档提交）。
- 第三轮推送前最终本地：tsc、lint 零警告、标准 mock 生产构建、Vitest 3473 通过/2 现有跳过、相关 Playwright 17 全过；首条真实浏览器场景已验证 h2 内输入 [[ 和回车插入且原标题块保留。真实生产后端 seeded-source 连续 3 次全过。
- 调试脚本已再次移出仓库；本地专用服务与 Supabase 再次停止，未改 3000/3200。所有 handoff 仍仅本地。
- 第三轮提交：2e09dfa639c5f54d835182daf5d3f44728be6738（标题键盘优先级 + 更聚焦的真实 e2e）。
- 远端 ls-remote 与 Actions API 均已确认该 HEAD；第三轮 run：39637255629。GitHub API 偶有 EOF/TLS 超时，重试查询，不把旧 HEAD 绿灯当新 HEAD 通过。
- 第三轮最终：run 39637255629 的 verify/db-test/e2e-test/sw-e2e/collab-e2e 五项全部成功，已按 HEAD 2e09dfa 逐项核验。准备 squash merge 并保留恢复所有本地 handoff 文件。
