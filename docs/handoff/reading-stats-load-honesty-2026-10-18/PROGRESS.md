# 执行进度：稍后读状态分段计数加载诚实处理（fix/reading-stats-load-honesty）

## 步骤 1：同步 master + 建分支 ✅

- `git checkout master && git pull origin master`：Already up to date，HEAD = `80218b7`（与任务基线一致）。
- `git checkout -b fix/reading-stats-load-honesty` 完成。

## 步骤 2：核对背景 1–4（基线 80218b7，apps/web/components/library/reading-view.tsx）✅ 全部属实

1. **计数查询吞错**：`fetchStats`（reading-view.tsx:314-330）`const { data } = await supabase.from("reading_items").select("reading_status").eq("user_id", user.id);` 只取 `data` 丢 `error`，`const all = data || [];` 后直接 `setStats(...)`——查询失败时四个计数全被覆盖成 0，伪装成「一篇都没有」。
2. **初始 state 是假 0**：reading-view.tsx:187 `useState({ total: 0, unread: 0, reading: 0, read: 0 })`，首次加载失败时 0 同样是假数字。
3. **计数显示位置**：reading-view.tsx:626-634，四个分段按钮内 `<span className="ml-1.5 text-xs text-muted-foreground">` 按 tab.value 显示 stats.total/unread/reading/read。
4. **fetchStats 调用点**（不改）：reading-view.tsx:359（refreshTick effect）、399（updateStatus）、408/424（deleteItem/撤销恢复）、512（batchUpdateStatus）、543（batchDelete）。

结论：问题存在且未被修过，按任务继续。

## 步骤 3：新增 lib/reading/stats-load.ts + 单测，接线 reading-view.tsx ✅

- `apps/web/lib/reading/stats-load.ts` 新增（与 list-load.ts 同构风格）：
  - `READING_STATS_LOAD_ERROR_MESSAGE = "计数加载失败"`；
  - `ReadingStats { total; unread; reading; read }`；
  - `countReadingStats(rows)`：单遍计数，未知/null 状态只计入 total（与旧 filter 语义一致）；
  - `nextReadingStatsAfterLoad({ previous, data, error })`：成功 → 重新计数 + 清错；失败 → stats 保留 previous 同引用（null 表示从未成功）、statsError 用 error.message 去空白非空值否则常量。
- `apps/web/lib/reading/stats-load.test.ts` 新增 8 个用例（countReadingStats 3 个：空数组全 0 / 各状态计数 / 未知与 null 只计 total；nextReadingStatsAfterLoad 5 个：成功重数清错 / 失败保留 previous 同引用 + 错误文案 / 失败且 previous=null → stats=null + 常量 / error.message 空白用常量 / data 为 null 无 error 也按失败）。任务要求至少 4 个，超额覆盖。
- `reading-view.tsx` 薄改 4 处（调用点 359/399/408/424/512/543 未动）：
  1. 新增 import（stats-load 的纯函数 + type）；
  2. `stats` state 改 `ReadingStats | null` 初值 null + 新增 `statsError` state（原 187 行处）；
  3. 新增 `statsRef`（镜像 itemsRef 模式：fetchStats 闭包取 previous，避免把 stats 加进 deps 造成 effect 重复拉取）；
  4. `fetchStats` 解构 `{ data, error }` 走 `nextReadingStatsAfterLoad` 落状态；
  5. 分段计数 span：`stats === null` 显示 `"—"`；span 加 `title={statsError ?? undefined}`；工具行后新增一行 `text-xs text-muted-foreground` 的 statsError 小字提示（role="status"，无 toast 无重试按钮，纯 Tailwind 不动 globals.css）。
- e2e 依赖核查：e2e 目录无任何对状态分段按钮（role=button, aria-pressed）计数文字的断言；`getByRole("tab", { name: "全部" })` 命中的是页级 tab（role=tab），与本改动无关；a11y 门是 axe 规则型（button-name/color-contrast），分段按钮有文字标签、span 类不变，不受「—」影响。未改任何 e2e 文件。

## 步骤 4：本地验证（仓库根目录）✅

- `corepack pnpm -C apps/web exec tsc --noEmit`：exit 0。
- `corepack pnpm -C apps/web lint`：No ESLint warnings or errors。
- `corepack pnpm -C apps/web exec vitest run`：exit 0，**Test Files 266 passed | 1 skipped (267)，Tests 2024 passed | 2 skipped (2026)**——基线 2016 passed / 2 skipped，+8 恰为本任务新增用例数。
  - 输出中 `Error: Not implemented: window.focus` 来自 lib/platform/notifications-click.test.ts 的既有 jsdom 噪音，非失败（该文件 passed）。
- e2e 未在本地跑（按任务约束）；未发现 e2e 对分段计数初始为 0 的依赖（见步骤 3 核查）。

## 步骤 5：提交 → push → PR → CI → 合并 ✅

- 提交 `62513de`（只含 4 个文件：stats-load.ts / stats-load.test.ts / reading-view.tsx / 本 PROGRESS.md；其它 docs/handoff/* 保持未跟踪）。
- push 首次遇瞬时 SSL_ERROR_SYSCALL，重试成功；分支 `fix/reading-stats-load-honesty` 已推远端。
- **PR #400** 已创建：https://github.com/joyworkon/Organize/pull/400
- 期间本机到 github.com 的网络两次间歇阻断（api 与 web 全 000，npmjs/baidu 正常，约 20 分钟后恢复），仅影响轮询，不影响远端 CI。
- **CI 五项全绿**（run 39103936667，总 11m42s）：verify 3m35s / db-test 1m52s / e2e-test 8m5s / sw-e2e 3m15s / collab-e2e 11m40s。
- `gh pr merge 400 --squash --delete-branch`：远端合并已成功，但本地 checkout master 被 PROGRESS.md 未提交更新挡住中断（合并成功、删分支未执行）；处理后重跑提示 already merged 并 fast-forward 本地 master。
- 远端特性分支第一次调用中断未删，已补 `git push origin --delete fix/reading-stats-load-honesty` + `git fetch --prune`；本地与远端分支均已清干净。

## 步骤 6：最终状态（本地记录，不提交）✅

- **PR #400** squash 合并进 master，合并提交 `f5f8020`（"fix(library): surface reading status tab count load failures instead of fake zeros (#400)"）；其上一提交为 #399 的 `a4f448f`（未动）。
- 本地 master 已同步 origin/master（`git pull` fast-forward 80218b7→f5f8020）。
- 按任务约束，合并后未再开文档 PR；本文件为最终状态，保持未提交。

## 完成定义核对

- ✅ PR 已 squash 合并进 master，本地 master 已同步。
- ✅ 计数查询失败不再显示假 0：从未成功时分段显示「—」，曾成功时保留上次数字（同引用）；失败有 title + 一行小字提示。
- ✅ 新增纯函数 stats-load.ts + 8 个单测；未改 fetchStats 调用点 / 主列表加载 / 标签筛选 / list-load.ts / API 路由 / e2e / globals.css。
- ✅ tsc exit 0；lint 无警告；vitest 全量 2024 passed / 2 skipped（基线 2016，+8）。
- ✅ CI 五项（verify / db-test / e2e-test / sw-e2e / collab-e2e）全绿。
- CI 五项全绿；PR #400 已于 2026-10-18 07:02:56Z（15:02 台北）squash 合并，合并提交 `f5f8020`；本地已切回 master 并同步到 `f5f8020`。
- （看护补记）ZCode 合并后进程未自行退出（期间遇一次 GLM 网关 504，可重试），已由看护结束进程；未开额外文档 PR。

## 完成 ✅

