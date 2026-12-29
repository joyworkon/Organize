# PROGRESS — 任务工作台侧栏详情次要数据加载诚实提示

任务：docs/handoff/task-inline-detail-load-honesty-2026-10-17/TASK.md
分支：`fix/task-inline-detail-load-honesty`（基于 master `e4f275a`，与基线一致）

## 步骤 1：同步 master、建分支 ✅

- `git checkout master && git pull origin master` → Already up to date，HEAD = `e4f275a`（#367）。
- `git checkout -b fix/task-inline-detail-load-honesty` 成功。

## 步骤 2：现状核对 ✅

逐条核对 `apps/web/components/tasks/task-inline-detail.tsx`（master `e4f275a` 版本）：

1. **「`loadChildren()` 只解构 `data`、从不检查 `error`」——属实。**
   126–139 行：`Promise.all` 并行查 5 个次要数据（`task_checklists` / `task_activities` /
   `task_attachments` / `task_tags` / `tags`），解构全部只取 `data`；任一查询失败时
   `data` 为 `null`，经 `|| []` 落成空数组并 setState。结果：侧栏显示没有子任务/附件/标签
   （339 行 `checklists.length > 0` 才渲染清单区、375 行 `tags.length > 0` 才渲染标签），
   动态区 371 行显示「暂无动态」。失败被伪装成「没有数据」。

2. **「切任务无旧请求保护；`loadChildren` 另在加标签后/上传附件后被调」——属实。**
   - `useEffect([task.id])`（141–148 行）切任务时调 `loadChildren()`，请求结果返回后
     无条件 setState，没有任何「当前 task.id / 最新请求」校验：任务 A 的慢响应晚到会
     覆盖任务 B 已加载的数据。
   - `loadChildren` 另有两处调用：`addTag` 成功后（200 行 `else await loadChildren();`）、
     `uploadAttachment` 成功后（270 行 `await loadChildren();`）。

参照实现（#367）：`app/(main)/tasks/[id]/page.tsx` 194–237 行已按
`failedTaskSecondarySections` + 分区替换 + `secondaryLoadFailures` state 的方式修复；
错误条与重试按钮的渲染在 682–698 行（`role="alert"` +
`border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive` +
`Button variant="outline" size="sm" className="min-h-11 px-2.5 text-xs md:min-h-11"`）。

## 步骤 3：实现 ✅

只改 `apps/web/components/tasks/task-inline-detail.tsx`（`lib/tasks/task-detail-load.ts` 未改，
直接复用 #367 已有导出 `failedTaskSecondarySections` / `taskSecondaryLoadErrorMessage`）：

- `loadChildren` 解构完整结果对象，`failedTaskSecondarySections(...)` 算失败列表存入新
  state `secondaryLoadFailures`；只对成功部分 setState（标签要求 `task_tags` 与 `tags`
  都成功才替换，与 #367 详情页一致）。
- 旧请求丢弃：`loadSeqRef` 自增请求号。任务切换（effect 内自增）与同任务内再次加载
  （重试/加标签/上传后）都会推进请求号；结果返回时请求号已过期则整个 return 不
  setState。单一机制同时覆盖「跨任务晚到」与「同任务重试竞态」，未再叠加 taskId ref
  （功能完全重叠）。
- 切任务重置：`useEffect([task.id])` 里同步清 `secondaryLoadFailures`、重置
  checklists/activities/attachments 为 `[]`、tags 为 `task.tags || []`，再发起新加载。
- 渲染：`</header>` 之后、滚动区之前插入 `role="alert"` 提示条
  （`border-b border-destructive/30 bg-destructive/10 px-5 py-2 text-xs text-destructive`）+
  「重试」按钮（`Button variant="outline" size="sm" className="min-h-11 px-2.5 text-xs md:min-h-11"`，
  点击重新 `loadChildren()`），写法与 #367 详情页重试按钮一致。
- 未动：`toggleChecklist`、离线队列、addTag/建副本/存模板/建便签/uploadAttachment 逻辑本身、
  `onUpdate`/`onDelete`、标题/描述保存、`globals.css`、`app/(main)/tasks/page.tsx` 与
  `app/(main)/tasks/[id]/page.tsx`、DB schema/RLS/RPC。
- 改动后 `corepack pnpm -C apps/web exec tsc --noEmit` 退出码 0。

## 步骤 4：测试 ✅

- 未给 `task-detail-load.ts` 加新纯函数：过期判断是一行 ref 比较、合并语义即「失败不
  setState」，抽纯函数没有新的可测面；已有纯函数 #367 已带 13 个用例覆盖。
- 新增组件测试 `apps/web/components/tasks/task-inline-detail.test.tsx`（jsdom +
  createRoot/act，仿 note-page-comments.test.tsx 模式；`createClient` mock 为可控
  deferred 的 fake supabase，日期弹层/提醒/层级/依赖/关联内容/附件列表等子组件 mock
  成占位，Radix select/dropdown-menu mock 成占位）。5 个用例：
  1. 附件查询失败 → `role="alert"` +「附件加载失败…」+ 重试按钮，成功的标签照常显示；
     点重试全成功 → 提示消失、展开附件区后数据补上。
  2. 重试时清单查询失败 → 不用空数组覆盖上次成功的清单数据（区块仍在）+ 提示如实报「子任务」。
  3. 重试时清单查询成功返回空 → 成功部分照常替换，区块消失、提示消失。
  4. 切换任务 → 立即清空上一任务的清单数据与失败提示（新任务请求挂起中）。
  5. 旧任务的晚到响应被丢弃，不覆盖新任务数据（B 显示「清单项2」）。
- 踩坑记录：fake supabase 的查询记录最初在 `then` 首次调用时注册，但 `Promise.all`
  调 then 发生在微任务里，render 后同步 resolve 找不到记录；改为 `from()` 调用时立即
  注册后全绿。附件列表在默认收起的 DetailSection 内，断言前需点开折叠区。

## 步骤 5：本地验证 ✅（仓库根目录）

| 命令 | 退出码 | 结果 |
| --- | --- | --- |
| `corepack pnpm -C apps/web exec tsc --noEmit` | 0 | 通过 |
| `corepack pnpm -C apps/web lint` | 0 | ✔ No ESLint warnings or errors |
| `corepack pnpm -C apps/web exec vitest run` | 0 | 246 文件通过 / 1 跳过；1874 用例通过 / 2 跳过（含新增 5 用例） |

（vitest 输出里 notifications-click.test.ts 有一段堆栈打印，为既有测试的 console 噪音，
不影响结果：exit 0、全部通过。）

## 步骤 6：提交 / PR / 合并 ✅

- 提交 `b674bb7`：`fix(tasks): surface secondary load failures in inline task detail`，
  只含 `apps/web/components/tasks/task-inline-detail.tsx`（+63/−10）与新增
  `apps/web/components/tasks/task-inline-detail.test.tsx`（306 行）；`docs/handoff/*` 保持未跟踪。
- PR **#368**：https://github.com/joyworkon/Organize/pull/368
- CI：首轮 4/5 绿，`collab-e2e` 失败于「同步块双浏览器可靠性（真实价位）：B-可读笔记但
  拿不到同步块」用例（`toolbarStatus(pageB, "同步失败")` 15s 超时）。
  **判定为与本改动无关的时序 flake，依据**：
  1. 本改动只触达 `TaskInlineDetail`（任务工作台侧栏详情组件），该用例走 `/notes`
     协作同步块链路（双浏览器 + collab-server + WebSocket 断连时序），不经过任务页面/该组件；
  2. 失败等待的是负向状态（断连后「同步失败」提示），对真实后端时序敏感；
  3. 本仓库 collab-e2e 有抖动前科（#314 修过三根因）。
  按任务书只重跑该 job 一次（`gh run rerun --failed`，attempt 2）：collab-e2e 11m21s 通过，
  其余 4 项沿用首轮结果 → **5/5 全绿**。
- `gh pr merge 368 --squash --delete-branch` 合并，master 前进到 `1c4791f`
  （#368 squash 提交），本地 master 已 pull 同步，特性分支本地/远程均已删除
  （`git fetch --prune` 清掉残留 remote-tracking 引用）。

## 结果

任务完成，无剩余事项。
