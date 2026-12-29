# 任务：待办工作台「经验/复盘」列表加载失败被伪装成「还没有复盘」（规划：五狗；执行：ZCode）

仓库 /Users/k/Documents/ZCode/Organize，基线 master `a2644e1`（#387 已合并）。只做下面这件事，不要扩大范围。

## 背景
`docs/design/migration-plan.md` 测试矩阵「data & network」：失败可重试、不假装成功、状态配文字。#381–#387 已修完笔记列表 / 收藏夹 / 标签列表 / 标签详情 / 倒数日 / 构思画布列表 / 资料库稍后读的同类问题。规划方核查发现**经验/复盘列表** `apps/web/components/lessons/lessons-list.tsx`（由 `/tasks/lessons` 与旧 `/lessons` 深链使用）仍不诚实：

1. `fetchLessons`（约 49–101 行）：`const { data: lessonsData } = await supabase.from("lessons")...` **不读 `error`**。查询失败时 `lessonsData` 多为 `null`，被 `(lessonsData || [])` 当成空列表；`finally` 里 `setLoading(false)` 后落到约 211–217 行 EmptyState「还没有复盘」（有筛选时「没有匹配的复盘」），把加载失败伪装成空库。
2. 同一次 `Promise.all` 里的 `lesson_tags` / `tags` 查询同样不检查 error。主列表失败是首要撒谎点；标签查询失败时 tag 映射变空，不应把已成功的 lessons 冲掉，也不应额外伪装成「没有匹配」。
3. 已有列表时再刷新：失败路径同样会 `setLessons([])`（因为用了 `lessonsData || []`），**冲掉上次成功快照**，比 canvas/reading 更糟。
4. 失败时没有 `loadError`、没有 destructive toast、没有重试、没有离线门控（参考 canvas/countdown/reading：在线才 toast，离线由顶栏角标表达；`isOnline()` 来自 `@/lib/offline/network`）。

应对齐 #386/#387 模式：抽出可单测纯函数 + 组件接线 loadError / 保留快照 / 错误 EmptyState + 重试。

## 目标
1. **纯函数（便于单测）**：新建 `apps/web/lib/lessons/list-load.ts`，导出例如
   - 常量 `LESSONS_LIST_LOAD_ERROR_MESSAGE = "复盘列表加载失败"`（或等价中文，与 UI 一致即可）；
   - `nextLessonsAfterLoad({ previous, data, error }: { previous: LessonWithTags[]; data: LessonWithTags[] | null; error: { message?: string } | null }): { lessons: LessonWithTags[]; loadError: string | null }`：
     - 有 `error`（或调用方认定失败）→ `lessons: previous`，`loadError` 为有意义文案（优先 `error.message` trim 后非空，否则用常量）；
     - 成功 → `lessons: data ?? []`，`loadError: null`。
   同目录新建 `list-load.test.ts`，至少覆盖：成功替换并清错；失败保留非空 previous；首屏失败 previous=[] 时 lessons 仍为 [] 且有 loadError；成功空数组 → `[]` 且 loadError null。
2. **组件改动**（`apps/web/components/lessons/lessons-list.tsx`）：
   - 新增 `loadError: string | null` state。
   - `fetchLessons`：
     - `lessons` 查询必须读 `error`；失败时用纯函数设 loadError、**保留 previous lessons**（不要 `setLessons([])`）、在线则 destructive toast。
     - 标签相关查询失败：不要冲掉已成功的 lessons；可 toast「标签信息加载失败」之类（可选，最小即可），主列表仍以 lessons 查询结果为准。
     - 成功：清 loadError，按现有逻辑组装 tags 后 setLessons / setAllTags。
     - `if (!user) return` 保持现有行为即可（不要借机改鉴权）。
   - 渲染（对齐 reading-view / canvas page / memos-view）：
     - `loading && lessons.length === 0 && !loadError` → 现有骨架屏；
     - `loadError && lessons.length === 0` → 错误 EmptyState（标题用失败文案，不要「还没有复盘」）+ outline 重试（清 loadError 后 `fetchLessons()`）；
     - `filtered.length === 0 && !loadError` → 维持现有空态「还没有复盘」/「没有匹配的复盘」；
     - `lessons.length > 0 && loadError` → 继续显示列表（按现有 filtered），上方 `role="alert"` 行内提示 + outline/sm 重试。
3. **勿做**：不改 `LessonCard`、删除/垃圾箱流程、路由（`/tasks/lessons`、`/lessons/new`）、标签筛选客户端逻辑、类型配置、`globals.css`、不借机重构布局或抽新 hook。真的空库/真的筛选无匹配文案保持不变。

## 执行步骤（按顺序，一步做完再做下一步）
1. `git checkout master && git pull origin master`（osxkeychain 挂起就用 `git -c 'credential.helper=!gh auth git-credential' pull origin master`），确认 HEAD 为 `a2644e1` 或更新；`git checkout -b fix/lessons-list-load-honesty`。**提交时只 add 本任务相关业务文件与本 handoff 的 PROGRESS.md**；不要把其它未跟踪的 `docs/handoff/*` 或 stash 外的旧 PROGRESS 塞进业务 PR。
2. 读 `apps/web/components/lessons/lessons-list.tsx` 的 `fetchLessons` 与空态渲染、参考 `lib/canvas/list-load.ts` / `lib/reading/list-load.ts` 与 `reading-view.tsx` 的 loadError UI，逐条核对背景 1–4 是否属实，写进 PROGRESS.md。并 `rg -n "还没有复盘|没有匹配的复盘" apps/web` 确认测试/e2e 依赖（成功空列表行为不变则不受影响）。若与描述不符（例如已被修过），停下写 PROGRESS.md + HANDOFF.md 退出，交给规划方。
3. 按「目标 1–2」做最小修改。
4. 测试（不新装依赖，vitest）：新用例全过；全量 `vitest run` 保持通过（基线 **1957 passed / 2 skipped**，只能多不能少，不能有失败）。
5. 本地验证并把命令与退出码写进 PROGRESS.md（仓库根目录跑）：
   - `corepack pnpm -C apps/web exec tsc --noEmit`
   - `corepack pnpm -C apps/web lint`
   - `corepack pnpm -C apps/web exec vitest run`（记录 passed/skipped）
   - **不要在本地跑 e2e**（会占用 3000 端口上的服务）。
6. 提交 → push → `gh pr create` → 等 CI 五项（verify / db-test / e2e-test / sw-e2e / collab-e2e）全绿 → `gh pr merge --squash --delete-branch`。不 force push、不直推 master。每步追加 PROGRESS.md。CI 失败先看日志判断是否与本改动有关；无关的已知 flake 可 `gh run rerun --failed` 一次。
7. 遇额度/限流/配额报错或额度剩约 3%：写 HANDOFF.md + PROMPT.md 后退出，不要硬撑。

## 完成定义
- PR 已 squash 合并进 master，本地 master 已 pull。
- 复盘列表请求失败不再显示「还没有复盘」/假「没有匹配的复盘」，有错误提示 + 重试；已有列表在刷新失败时保留；离线不弹 destructive toast。
- 纯函数单测覆盖上述分支；tsc/lint/vitest 全绿；CI 五项全绿。
