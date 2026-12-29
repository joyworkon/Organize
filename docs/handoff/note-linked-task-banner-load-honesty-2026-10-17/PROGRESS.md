# 笔记页「关联任务」横幅加载失败不谎报、计数如实

任务：`LinkedTaskBanner` 加载失败不谎报成「无关联任务」、切笔记不串数据、「等 N 个」显示真实总数。

## 步骤 1：同步 master、建分支 ✅

- `git checkout master && git pull origin master` → HEAD `ec350a7`（与任务基线一致，无新提交）
- 分支 `fix/note-linked-task-banner-load-honesty` 已建

## 步骤 2：核对现状（4 点是否属实）✅

逐条核对 `apps/web/components/notes/linked-task-banner.tsx`（基线全文 61 行）与挂载点 `app/(main)/notes/[id]/page.tsx:1691`：

1. **`load()` 只取 `data` 忽略 `error`：属实。** L25 `const { data } = await supabase...`，L32 `setTasks((data || []) as LinkedTask[])`。查询失败时 `data` 为 null → `setTasks([])` → L40 `if (tasks.length === 0) return null`，网络/服务端错误被谎报成「这篇笔记没有关联任务」，且无重试入口。
2. **失败清空上次成功列表：属实。** L32 无条件用 `(data || [])` 整体替换，失败时把上一轮成功数据清掉。
3. **切 `noteId` 不先清旧列表：属实。** effect 依赖 `[noteId, supabase]`，但函数体内没有先重置 state；新笔记加载返回前旧 tasks 仍在渲染，可能短暂显示上一篇笔记的关联任务。
4. **`.limit(3)` + 「等 {tasks.length} 个」计数错误：属实。** L31 `.limit(3)`，L57 `等 {tasks.length} 个`（tasks.length 上限 3）。真实关联任务 >3 时显示「等 3 个」，计数不真实。

挂载点 `page.tsx:1691` `<LinkedTaskBanner noteId={noteId} />`，props 只有 `noteId`，本次不改。`page.test.tsx:48` 对该组件整体 mock 成 `() => null`，本次接线不动该 mock（全量 vitest 已验证未改坏）。

参考实现：`lib/notes/backlinks-load.ts`（#361）、`backlinks-related-load.ts`（#362）、`components/notes/backlinks.tsx` 的 `lastSuccessRef` + `retryCount` + `role="alert"` 写法。

## 步骤 3：最小诚实修复 ✅

- [x] 3a 新建纯函数 `apps/web/lib/notes/linked-task-banner-load.ts`：
  - `nextLinkedTasksAfterLoad({ previous, data, error, count })` → `{ tasks, total, loadError }`：成功 → 新数据、`total = count ?? data.length`、清错；失败 → 保留 previous 的 tasks/total、`loadError = LINKED_TASKS_LOAD_ERROR_MESSAGE`
  - `shouldHideLinkedTaskBanner({ tasks, loadError })`：仅 `tasks.length===0 && loadError===null` 为真
  - `linkedTasksOverflowLabel(total, shown)`：`total > shown` → `等 ${total} 个`，否则 null
  - 常量 `LINKED_TASKS_LOAD_ERROR_MESSAGE = "关联任务加载失败"`
- [x] 3b `LinkedTaskBanner` 接线：select 加 `{ count: "exact" }`（表/条件/排序/limit 均不变）；读取 `error`；失败时横幅内 `role="alert"` 红色提示 + 「重试」按钮（`retryCount` 递增触发重载）；有旧数据时提示后缀「，显示的是上次加载结果」；样式类与链接行为保持不变
- [x] 3c `noteId` 变化先在独立 effect 清空 previousRef / tasks / total / loadError（previous 走 ref，避开 #362 踩过的 effect 闭包旧值坑）；保留 `active` 防过期响应
- [x] 3d 未越界确认：无 DB/RPC/SQL 改动；未动 Backlinks/历史/分组/标签/评论；page.tsx 未改（挂载点 props 不变）

## 步骤 4：单测 ✅

`apps/web/lib/notes/linked-task-banner-load.test.ts`，14 个用例覆盖任务要求的全部场景：成功替换且 total 取 count；count null 退回 data.length；成功且为空；无错 data null；失败保留 previous；失败后恢复；shouldHide 四分支（成功空/有任务/首次失败/旧数据+失败）；overflowLabel total>shown / total<=shown。

## 步骤 5：本地验证 ✅

- `corepack pnpm -C apps/web exec tsc --noEmit` → 退出码 0
- `corepack pnpm -C apps/web lint` → 退出码 0（No ESLint warnings or errors）
- `corepack pnpm -C apps/web exec vitest run` → 退出码 0（Test Files 240 passed | 1 skipped；Tests 1838 passed | 2 skipped；jsdom "window.focus" 报错为无关通知测试的既有噪音，非失败）

## 步骤 6：提交 / PR / 合并 ✅

- 提交 `80dde18` `fix(notes): keep linked task banner honest when tasks fail to load`（只 add 组件 + 纯函数 + 测试 3 个文件；docs/handoff/* 保持未跟踪）
- 分支已推送，PR #363 已开（正文含问题/改法/测试）
- CI 五项全绿（verify 3m24s / db-test 2m28s / sw-e2e 4m11s / e2e-test 8m31s / collab-e2e 10m56s），无重跑
- `gh pr merge 363 --squash --delete-branch` 已合并；远端特性分支已删，本地引用已 prune
- master 已同步：本地 master = origin/master = `d6d5971`（squash 提交「fix(notes): keep linked task banner honest when tasks fail to load (#363)」，父提交 `ec350a7`）

## 结论

全部完成，无剩余事项。
