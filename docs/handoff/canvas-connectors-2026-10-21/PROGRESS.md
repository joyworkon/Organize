# Canvas connectors 进度（本地，不提交）

- 目标：完成 TASK.md 的自由元素连接线，390/1440 验证、PR 五项 CI 全绿后 squash 合并并清理分支。
- 仓库：/Users/k/Documents/ZCode/Organize；分支 feat/canvas-connectors；起点 d51d0c6bceede0435b974b86a017a5af72da6886。
- 已执行：保留原有 tracked handoff 改动（stash 后恢复），checkout master、pull --ff-only、建分支。
- 调研：model/history/clipboard/validation/snap/free-*.ts、viewport/free-item/store/工作区等；原模型和组件无 connector/edge 功能。
- 已实现（尚待验证）：可选 connectors 数据；旧数据归一空数组；校验；纯函数几何/创建/更新/删除；删除与移入页面级联；组复制粘贴端点重映射；连接线选区和历史；SVG/端点/工具条/触屏点击连接交互初稿。
- 下一步：完成编译修复与单测/E2E，检查保存/恢复/缩略图边界；跑 tsc、零警告 lint、完整 vitest、相关 canvas Playwright（390/1440）；提交指定源文件（不得提交 TASK/PROMPT/PROGRESS），push、开 PR、等五 CI。
- 额度：没有可用五小时/周额度查询工具，剩余额度未知；未启用子 Agent。
- 现有用户未提交文件均为 docs/handoff 下旧任务记录，原样保留；当前任务源代码为未提交实现。未触碰 3000/3200 进程。
- PR/CI：尚未创建/运行。模型：GPT-6（Codex）；没有更具体型号标识可确认。

## 第一轮验证
- canvas 范围 Vitest：49 files / 531 tests 全通过。
- 完整 Vitest：398 passed files + 1 skipped；3347 passed tests + 2 skipped。
- pnpm typecheck 通过；pnpm next lint --dir lib --dir components --dir app --max-warnings 0 通过。
- mock next build 通过。首次并行 tsc 与 build 曾因 .next/types 正被重建报缺文件，构建完成后单独 tsc 已通过。
- 新 E2E 第一轮：实时跟随/级联/复制/预览用例通过；390/1440 用例因测试错误预期“已保存”精确文本失败，实际为“已保存（演示模式，仅本机）”。现改为断言现有诚实状态，SPA 返回列表再打开验证已保存内容（mock 不跨整页 reload 保留远端行）。

## 交互与设计复核
- canvas-connectors.spec.ts 第二轮 3/3 通过（390、1440、桌面拖线/实时几何/剪贴板/删除/预览）。保存后 SPA 重开内容保留。
- 手机保持正文预览，仅允许连接编辑；更新说明与页面规格。发现提示条覆盖工具条、触屏色板溢出，已调整并加边界断言。
- 追加键盘连接/标签/Backspace/预览断言，以及 CAS 旧 revision 不得覆盖已保存连接线的断言，待新构建后执行。
- 最终代码完整 Vitest 再跑：398 passed files + 1 skipped；3347 passed tests + 2 skipped。
- collab-server pnpm build（tsc）+ test：3 files / 24 tests 通过。
- 画布沿用现有整文档自动保存与 revision CAS；仓库无画布 CRDT 实时协作层，此任务未引入新的同步协议。连接数据在同一个 content 中保护。

## 最终浏览器回归进行中
- 使用临时 apps/web/.canvas-e2e.config.ts 将相关既有 canvas 规格基准宽度设为 1440；新连接线用例与列表用例各自覆盖 390/1440。
- 新增键盘、触屏、样式、CAS 断言在 390 已通过。1440 的可选“手机提示”边界断言曾直接等待不存在的 note 导致超时；已改为仅 390 检查，属于测试问题，不涉及产品代码。
- 全量相关 canvas 规格共 74 项运行中，结束后重跑修正后的连接线规格。临时 config 不提交。
- 重新构建通过，构建后 pnpm typecheck 通过；零警告 lint 通过；本地 /tmp/canvas-* 日志保存验证输出（不含凭据）。

## 回归发现并修复交互冲突
- 原 canvas-free-resize 多选用例暴露真实问题：上边连接点的 24px 点击区覆盖旧移动手柄中央，首个元素实际没有被移动，后续被第二个重叠元素挡住。
- 已修复：可连接时移动手柄上移额外 24 屏幕像素；左右连接点与 resize 手柄保持 28 屏幕像素间隔（随 zoom 换算），保留四边锚点几何。
- 中止自己启动的过期 Playwright 进程（PID 85543；其服务仅占 3100），准备重建并重跑全部 74 项。没有操作 3000/3200 进程。
- 上一轮未跑完，不能记为全通过；已通过项与失败 trace 在临时日志/测试目录，新一轮将产生最终结果。

## 修复后验证
- 第三次 mock 构建通过；构建完成后 pnpm typecheck 与零警告 lint 均通过。
- 最新完整 Vitest：398 passed files + 1 skipped；3347 passed tests + 2 skipped。
- 最终 74 项 canvas E2E 已启动，新增 5 项（390/1440 鼠标/触屏/键盘/CAS/历史/预览）全部通过，继续等待原有规格。
- 1440 回归还暴露原图片三入口用例固定创建位置把加列按钮放到属性栏后面；仅在该用例加“适合全部”后再操作，使用真实可见点击，不改产品行为。

## 最后一组旧规格同步
- 修复后整组跑到完成：72/74 通过；剩余两项为测试适配：canvas.spec 固定落点的加列按钮在 1440 被属性栏挡住，已收起面板+适合全部后再操作并保留原 100% 尺寸断言；visual-canvas.spec 旧手机只读提示已改为新连接提示，同时断言画布名 readonly、内容编辑/缩放控件隐藏。
- 修改 visual 用例时第一次脚本工作目录不匹配而未写入，已用绝对路径修正；停止自己刚启动的旧发现列表测试 PID 87214 后完整重启。没有操作 3000/3200。
- 最终再跑完整 74 项中；产品实现自第三次构建后未再修改，当前仅同步受影响 E2E 规格。

## 本地验收完成
- 完整相关 canvas Playwright：74/74 通过（最终日志 /tmp/canvas-e2e-verified.log，约 2.8 分钟）；390/1440 连接线和列表用例，以及 390 手机内容预览均通过。
- 最终构建、tsc、零警告 lint、Web 完整 Vitest（3347 通过 / 2 原有跳过）、collab-server tsc + 24 测试通过。
- 已删除本地临时 Playwright config；关键日志和 390/1440 截图复制到本目录 artifacts/（不提交）。
- 已核对暂存区仅 25 个本任务源代码/测试/产品文档文件，无 TASK/PROMPT/PROGRESS。下一步 commit、push、PR、五 CI 全绿后 squash merge。

## 已提交并开 PR
- commit：2bdf1266189106cef04a86906ea4dea9f10901b3。
- 已正常 push feat/canvas-connectors（未 force push；未推 master）。
- PR #498：https://github.com/joyworkon/Organize/pull/498 。描述包含用户变化、数据/历史/CAS 合同和本地验证。
- 正在等待 verify / db-test / e2e-test / sw-e2e / collab-e2e 五项全部完成且 success；尚未合并。
- 额度查询工具仍不可用，五小时/周剩余未知。交接文件均只保留本地。

## CI 进展
- CI run：https://github.com/joyworkon/Organize/actions/runs/39546951761（HEAD 2bdf126）。
- verify：SUCCESS（4m17s）。
- db-test：SUCCESS（1m41s）。
- sw-e2e：SUCCESS（4m11s）。
- e2e-test / collab-e2e：仍在运行浏览器测试；尚未合并。
- 本地 gh watch 曾遇一次 TLS bad record MAC，重新 watch 后正常；不是 CI 失败。

## 首轮 CI 失败与修复
- 首轮五项：verify / db-test / sw-e2e / collab-e2e 全 SUCCESS；e2e-test 仅 canvas.spec.ts 旧布局用例失败（164 通过 / 22 原有跳过 / 1 失败）。新连接线规格全部通过。
- 根因：CI 默认 1280 宽度下，适合全部实际缩放为 96.875%，后续仍与缩放前的 560px 宽比较（实测 542.5px）；1440 本地 fit 保持 100%，所以未暴露。
- 修复仅 E2E：适合全部后明确点“重置为 100%”并断言实际比例，再比较边距与宽度。
- 正在用临时双项目 config（1280 / 1440）重跑整个 canvas.spec.ts；通过后常规追加提交并 push，不 force push。尚未合并。
- 失败日志 /tmp/canvas-ci-failure.log；CI run 39546951761 可供复查。

## CI 修复已推送
- 追加提交 97fedc4（test(canvas): restore actual zoom before layout assertions），正常 push；实现代码未变，只有旧 E2E 的缩放前提修复。
- 整份 canvas.spec.ts 在 1280 / 1440 双宽度 18/18 通过（47.1s），日志已保存 artifacts/canvas-e2e-ci-fix.log。
- PR #498 描述补充双宽度验证；等待新 HEAD 的五项 CI 重新全部成功。
- 初轮失败日志保留 artifacts/canvas-ci-first-failure.log。尚未合并。

## 新 HEAD CI
- HEAD：97fedc469f3b79b9e0bff9b24738545a5b199d0e。
- run：https://github.com/joyworkon/Organize/actions/runs/39548054662 。
- verify / db-test / sw-e2e：SUCCESS。
- e2e-test / collab-e2e：运行中，尚未合并。gh GraphQL watch 本机网络偶发 EOF，已改用 REST check-runs 查询当前 HEAD；不影响云端任务。

## 当前 4/5 CI 成功
- 新 HEAD 97fedc4 的 e2e-test 已 SUCCESS，旧布局缩放修复在 CI 验证通过。
- verify / db-test / sw-e2e 同为 SUCCESS。
- collab-e2e 浏览器阶段完成，最后 Verify shared rate limit（A06 two-instance acceptance）仍在执行；等待最终 SUCCESS，尚未合并。

## 完成
- PR #498 已于 2026-10-21 05:23:08 UTC squash 合并：https://github.com/joyworkon/Organize/pull/498 。
- master / origin/master HEAD：c4b2d88172168bca2b2819762ca78b618279c99c（feat(canvas): 自由元素连接线与箭头 (#498)）。
- 合并前最新 HEAD 97fedc4 的五项 CI 全部 COMPLETED / SUCCESS：verify、db-test、e2e-test、sw-e2e、collab-e2e。结果保存 artifacts/ci-final.json；run 39548054662。
- 已 git checkout master && git pull --ff-only；本地 feat/canvas-connectors 已删除，远端分支也已删除并 fetch --prune 确认。
- 已核对 master 的实现/测试/产品文档树与 CI 验证的 feature HEAD 完全一致；暂存区空；原有未提交 handoff 文档改动全部保留，未混入产品提交。
- TASK.md、PROMPT.md、PROGRESS.md 及 artifacts 均只在本地，没有提交。
- 本地最终验证：Web tsc、零警告 lint、production mock build、完整 Vitest 3347 通过（2 原有跳过）；collab-server tsc + 24 测试通过；画布组 74/74；CI 修复后 canvas.spec 双宽度 1280/1440 18/18。390 与 1440 的连接线/列表/手机预览已验证。
- 已完成全部任务，无待处理实现或 CI 失败；未使用 force push，未直接推 master，未杀 3000/3200 进程。
- 所用模型：GPT-6（Codex），未使用子 Agent。最终仍无可用额度查询工具，五小时/周余量未知。
