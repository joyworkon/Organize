# PROGRESS — 任务详情页次要数据加载失败诚实提示

任务全称见本目录 TASK.md。基线 master `fa4e45b`（#366 已合并）。

## 步骤 1：同步与建分支 ✅

- `git checkout master && git pull origin master`：HEAD = `fa4e45b`（与基线一致，无更新）。
- 已建分支 `fix/task-detail-secondary-load-honesty`。
- 下一步：核对现状。

## 步骤 2：现状核对（apps/web/app/(main)/tasks/[id]/page.tsx @ fa4e45b）✅

1. **「5 个次要查询只解构 data、从不检查 error」——属实。**
   `loadTask()` 165–215 行：186 行 `const [{ data: checklistData }, { data: tagLinks }, { data: tagsData }, { data: attData }, { data: actData }] = await Promise.all([...])` 一次性解构 5 个查询（`task_checklists` / `task_tags` / `tags` / `task_attachments` / `task_activities`）的 `data`，全部丢弃 `error`。198–208 行把 `|| []` / 空循环后的结果直接 setState——任一查询失败（RLS/网络/500）都被当成空数据，页面显示「无附件」/无标签/无动态/无清单项，与真·空无法区分。
2. **「主记录失败页无重试按钮」——属实。**
   542–552 行 `if (error || !task)` 分支：只渲染错误文案 + `<Link href="/tasks">返回任务列表</Link>`，无任何重试入口。错误文案来源：`.single()` 抛错 → catch → `setError("加载任务失败")`；`!taskData` → `setError("任务不存在")`（近乎死分支，`.single()` 无行时本身返回 error）。

参照物：#363 `lib/notes/linked-task-banner-load.ts`（纯函数 + 状态计划）、`note-save-status.tsx:100`（重试按钮 `Button variant="outline" size="sm" className="min-h-11 px-2.5 text-xs md:min-h-11"`，min-h-11 = 44px）。

设计决定（任务留的二选一）：**次要数据失败后的「重试」重新调用完整 `loadTask()`**（而非只重载次要数据）——主记录重试同一个入口，代码路径单一；loadTask 开头会清空失败列表并在成功后整体恢复。

下一步：步骤 3 最小诚实修复（新建 `lib/tasks/task-detail-load.ts` 纯函数 + page.tsx 接线）。

## 步骤 3：最小诚实修复 ✅

- 新建 `apps/web/lib/tasks/task-detail-load.ts`：
  - `failedTaskSecondarySections({ checklists, tagLinks, tags, attachments, activities })` → `TaskSecondarySection[]`（"子任务" | "标签" | "附件" | "动态"；`task_tags` 与 `tags` 任一 error 都推「标签」且天然去重；输出顺序固定 子任务→标签→附件→动态）；
  - `taskSecondaryLoadErrorMessage(sections)` → 非空时 `` `${sections.join("、")}加载失败，显示的内容可能不完整` ``，空列表返回 null。
- `page.tsx` 接线：
  - 新 state `secondaryLoadFailures: TaskSecondarySection[]`；`loadTask()` 开头清空；
  - 5 个次要查询改为解构整个结果对象，失败区块进 `failedTaskSecondarySections`，成功区块才 setState（标签区要求 `tagLinks` 与 `tags` 两者都成功才替换，任一失败保留原值）；主记录查询与 `.single()` 逻辑未动；
  - 操作行（`organize-detail-bar`）下方、标题 Card 之前：失败列表非空时渲染 `role="alert"` 提示条（`text-destructive` + `border-destructive/30 bg-destructive/10`）+「重试」按钮（`Button variant="outline" size="sm" className="min-h-11 px-2.5 text-xs md:min-h-11"`，与 note-save-status.tsx:100 的 44px 写法一致），点击调 `loadTask()`；
  - 主记录 `error` 分支：文案不动，新增「重试」按钮（同一 44px 写法）与「返回任务列表」并排；「任务不存在」文案未改。
- 未改 `globals.css`（纯 Tailwind 组合）；未触碰 saveTask / 子任务勾选删除 / 离线队列 / handleStatusChange / 附件上传 / 删除任务 / 任务列表页 / task-inline-detail / DB schema / RLS / RPC。
- 关于「重试」范围的二选一：**重载完整 `loadTask()`**（理由见步骤 2），非只重载次要数据。

## 步骤 4：单测 ✅

- 新建 `apps/web/lib/tasks/task-detail-load.test.ts`（8 用例）：全部成功→空列表；单个失败→对应名称（子任务/附件/动态各一）；`task_tags` 与 `tags` 同时失败→只一次「标签」；任一失败也算「标签」；多失败→固定顺序输出（与覆盖顺序无关）；文案函数空列表→null、单失败文案、多失败顿号拼接且恒定。
- 未为 page.tsx 加组件测试：详情页依赖 Supabase client / 路由 / 大量子组件，mock 成本高；加载决策逻辑已全部抽到纯函数覆盖，页面仅剩接线。与 #363 的做法一致（只测纯函数）。

## 步骤 5：本地验证 ✅（仓库根目录执行）

- `corepack pnpm -C apps/web exec tsc --noEmit` → 退出码 0
- `corepack pnpm -C apps/web lint` → 退出码 0（No ESLint warnings or errors）
- `corepack pnpm -C apps/web exec vitest run` → 退出码 0；Test Files 245 passed | 1 skipped，Tests 1869 passed | 2 skipped（含新文件 8 例；notifications 测试的 jsdom「window.focus Not implemented」为既有噪音，测试本身通过）

下一步：步骤 6 提交 + push + PR + 等 CI。

## 步骤 6：提交 / PR / CI / 合并 ✅（任务完成）

- 分支提交 `08ade49`（只 add 了 page.tsx + 两个新文件；`docs/handoff/*` 保持未跟踪），push 后开 PR **#367**。
- CI 五项全绿（首跑，无重试）：verify 3m15s / db-test 2m31s / e2e-test 6m55s / sw-e2e 3m5s / collab-e2e 10m12s。
- `gh pr merge 367 --squash --delete-branch` → master `e4f275a`（fix(tasks): surface secondary load failures on task detail page (#367)）；本地/远程特性分支已删，master 已同步。
- 工作树干净（仅 `docs/handoff/*` 未跟踪，符合约定）。无剩余事项。


