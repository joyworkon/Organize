# 任务：稍后读页状态分段计数（全部/未读/在读/已读）加载失败被静默吞成 0（规划：五狗；执行：ZCode）

仓库 /Users/k/Documents/ZCode/Organize，基线 master `80218b7`（#396/#397/#398 已合并；#399 是另一个只改 PROGRESS.md 的文档 PR，不要动它）。只做下面这件事，不要扩大范围。

## 背景
`docs/design/migration-plan.md` 测试矩阵「data & network」：失败可重试、不假装成功、状态配文字。#381–#398 已修完同类问题（最近：#398 速记页标签计数、#396 画布资料面板搜索）。稍后读主列表已由 `lib/reading/list-load.ts` 诚实处理，但状态分段计数还没处理。

规划方核查（基线 `80218b7`，`apps/web/components/library/reading-view.tsx`，815 行）：

1. **计数查询**（约 314–330 行 `fetchStats`）：`const { data } = await supabase.from("reading_items").select("reading_status").eq("user_id", user.id);` 只取 `data`、丢掉 `error`，然后 `const all = data || [];` 直接 `setStats(...)`。查询失败时四个计数全被覆盖成 **0**，用户会以为「一篇都没有 / 没有未读」。
2. 初始 state 是 `{ total: 0, unread: 0, reading: 0, read: 0 }`（约 187 行），首次加载失败时 0 同样是假数字。
3. 计数显示在状态分段按钮里（约 626–634 行 `<span className="ml-1.5 text-xs text-muted-foreground">`）。
4. `fetchStats` 在改状态、删除、恢复等多处被调用（约 359/399/408/424/512/543 行）——这些调用点**不要改**，只改 `fetchStats` 内部与显示。

## 目标
1. **新增纯函数**（建议路径）：`apps/web/lib/reading/stats-load.ts` + `stats-load.test.ts`（`lib/reading/` 已存在；勿改 `list-load.ts` 等现有文件）。
   - `ReadingStats` 类型 `{ total; unread; reading; read }`。
   - `countReadingStats(rows: Array<{ reading_status?: string | null }>): ReadingStats`。
   - `nextReadingStatsAfterLoad({ previous, data, error }): { stats: ReadingStats | null; statsError: string | null }`：
     - 成功（`error` 为空且 `data` 非 null）→ `stats = countReadingStats(data)`，`statsError = null`；
     - 失败 → `stats = previous`（同引用；`previous` 为 null 表示从未成功加载过），`statsError` = error.message 去空白后非空则用它，否则用常量。
   - `READING_STATS_LOAD_ERROR_MESSAGE` 常量，如 `"计数加载失败"`。
   - 单测至少 4 个：空数组 → 全 0；各状态计数正确（含未知/null 状态只计入 total）；失败且有 previous → 保留 previous 同引用 + 错误文案；失败且 previous 为 null → stats 为 null；error.message 为空白时用常量。
2. **组件改动**（仅 `reading-view.tsx`）：
   - `stats` state 改为 `ReadingStats | null`，初值 `null`（表示还没成功加载过）；新增 `statsError` state。
   - `fetchStats` 解构 `{ data, error }`，用 `nextReadingStatsAfterLoad` 落状态；`supabase.auth.getUser()` 无用户时维持原来的直接 return。
   - 分段按钮计数：`stats` 为 null 时显示 `"—"`（不是 0）；有 stats 时照常显示数字。`statsError` 非空时给计数 span 加 `title={statsError}`，并在分段条后（或计数旁）显示一行很小的提示（`text-xs text-muted-foreground`，内容为 statsError），不加 toast，不加重试按钮（其它操作触发的 fetchStats 会自然重试）。
   - 样式只用少量 Tailwind；**不改 `globals.css`**。
3. **勿做**：不改主列表加载 / 标签筛选 / 改状态·删除·恢复逻辑及其 fetchStats 调用点、`lib/reading/list-load.ts`、API 路由、e2e 文件；不重构分段条布局；不扩到其它视图。

## 执行步骤（按顺序，一步做完再做下一步）
1. `git checkout master && git pull origin master`（osxkeychain 挂起就用 `git -c 'credential.helper=!gh auth git-credential' pull origin master`），确认 HEAD 为 `80218b7` 或更新；`git checkout -b fix/reading-stats-load-honesty`。**提交时只 add 本任务业务文件与本目录 PROGRESS.md**；其它未跟踪 `docs/handoff/*` 保持未跟踪。
2. 核对背景 1–4 是否属实，结果写入 PROGRESS.md。若已修好则说明并停止。
3. 新增 `lib/reading/stats-load.ts` + 单测；再改 `reading-view.tsx` 接线。
4. 本地验证（仓库根目录）：
   - `corepack pnpm -C apps/web exec tsc --noEmit`
   - `corepack pnpm -C apps/web lint`
   - `corepack pnpm -C apps/web exec vitest run`（全量）
   记录退出码与 vitest 通过数（基线 **2016 passed / 2 skipped**，本任务应至少 +4）。不在本地跑 e2e。若有 e2e 断言依赖分段计数初始为 0，先在 PROGRESS.md 记下再决定（一般不应有）。
5. 提交 → push → `gh pr create` → 等 CI 五项（verify / db-test / e2e-test / sw-e2e / collab-e2e）全绿 → `gh pr merge --squash --delete-branch` → 本地切回 master 并 pull。不 force push、不直推 master。每步追加 PROGRESS.md。CI 若失败：看日志修复后再推（普通 push），同一失败修两次仍不行就写 HANDOFF.md 退出。
6. **合并后不要再开只改 PROGRESS.md 的文档 PR**：合并后的最终状态写进本地 PROGRESS.md 即可（保持未提交），然后退出进程。

## 完成定义
- PR 已 squash 合并进 master，本地 master 已同步，进程已退出。
- 计数查询失败不再显示假 0：从未成功时显示「—」，曾成功时保留上次数字；失败有文字提示。
- 新增纯函数 + 单测；未改调用点 / 主列表 / 标签筛选 / API / e2e / globals.css。
- tsc / lint / vitest 全绿；CI 五项全绿。

## 额度/限流
若额度剩约 3% 或遇限流/配额报错：写 HANDOFF.md + PROMPT.md（含已完成步骤、未完成步骤、确切文件与命令）后退出，不要硬撑。
