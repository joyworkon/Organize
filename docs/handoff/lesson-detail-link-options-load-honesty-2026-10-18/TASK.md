# 任务：复盘详情页「关联任务/阅读/笔记」选项列表加载失败被静默吞成空下拉（规划：五狗；执行：ZCode）

**执行 Agent：ZCode（GLM-5.3）**。Codex 约到 2026-10-22 前不可用，故本任务派给 ZCode，不用 Codex / Kimi。

仓库 `/Users/k/Documents/ZCode/Organize`，基线 master `eb33c9e`（#404 lesson-detail-tags-load-honesty 已合并）。只做下面这件事，不要扩大范围。

## 背景
`docs/design/migration-plan.md` 测试矩阵「data & network」：失败可重试、不假装成功、状态配文字。#381–#404 已修完多处同类问题（含 #404 复盘详情页**标签**加载失败诚实 + 保存不删标签）。#404 明确把「新建 loadOptions」与关联条目补取留到后续——本任务只收 **关联选项三列表**（tasks / reading_items / notes），不收关联条目补取、不收标签。

规划方核查（基线 `eb33c9e`，`apps/web/app/(main)/lessons/[id]/page.tsx`）：

1. **编辑态 `fetchLesson`（约 129–139 行）**：`Promise.all` 里只解构了 `tags` 的 `error`；`tasks` / `readings` / `notes` 三个查询只取 `data`，随即 `setTasks((tasksData || []) as Task[])` 等。任一查询失败 → 对应 state 被置空 → 三个「关联任务/阅读/笔记」`<Select>` 只剩「无」，**伪装成用户没有任何可选条目**。
2. **新建态 `loadOptions`（约 193–207 行）**：同样四个查询只取 `data`、失败变空数组；三个关联下拉同样撒谎。本任务**一并修**新建态的 tasks/readings/notes（tags 的 allTags 选项本轮仍不改，交给已有 tagsLoadError / 后续）。
3. **不在本任务**：关联条目补取（`linkedTask` / `linkedReading` / `linkedNote` 的 `.single()`，约 159–169 行）；`lessonError → setMissing`；`detail-tags.ts` / 标签保存逻辑；复盘列表页；TagSelector 组件本身。

## 目标
1. **新增纯函数**：`apps/web/lib/lessons/detail-link-options.ts` + `detail-link-options.test.ts`。
   - 常量 `LESSON_LINK_OPTIONS_LOAD_ERROR_MESSAGE = "关联选项加载失败"`。
   - 类型可简化为 `{ id: string; title: string | null }[]` 三份列表（与页面 Select 用到的字段对齐即可）。
   - `nextLinkOptionsAfterLoad({ previous, tasks, readings, notes })` → `{ tasks, readingItems, notes, loadError: string | null }`：
     - `tasks` / `readings` / `notes` 形如 `{ data: T[] | null; error: { message?: string } | null }`。
     - **任一** error 为真（或该路 data 为 null 且无明确成功）→ `loadError` 取首个非空 `error.message`（trim 后空则回退常量）；失败的那一路保留 `previous` 对应列表，成功的那一路用 `data ?? []` 替换。
     - 三路都成功 → 三份列表整体替换，`loadError = null`（成功空数组是真空态，允许）。
   - 单测至少 6 个：三路成功替换清错；仅 tasks 失败保留 previous.tasks、更新另两路并有 loadError；message 空白回退常量；三路都失败全保留 previous；首屏 previous 全空 + 失败 → 仍空但有 loadError；三路成功空数组 → 真空态无错。
2. **页面改动**（仅 `app/(main)/lessons/[id]/page.tsx`）：
   - 新增 `linkOptionsLoadError` state（与已有 `tagsLoadError` 分开）。
   - `fetchLesson`：接住 tasks/readings/notes 三路 `error`，与 `previous`（可用 ref 存上次成功的三列表，或直接读当前 state 快照——优先 `useRef` 避免闭包陈旧）一起交给 `nextLinkOptionsAfterLoad`；落 setTasks / setReadingItems / setNotes / setLinkOptionsLoadError；成功时同步 ref。
   - 新建态 `loadOptions`：同样三路走纯函数（previous 初值为空数组即可）；不要动 tags/`setAllTags` 的现有写法。
   - UI：在三个关联 Select 所在区块附近（编辑表单里），`linkOptionsLoadError` 非空时显示 `role="alert"` 的 `text-xs text-destructive` 错误行（文案可用常量或「关联选项加载失败，下拉可能不完整」）+「重试」按钮：编辑态调 `fetchLesson`，新建态再跑一次 `loadOptions`（可用 `reloadCount` 或直接调用）。有旧快照时**保留**下拉内容，只加错误行；无快照（三列表皆空）时仍显示三个 Select（至少有「无」），但必须有错误行，不得只靠空下拉暗示。
   - 样式只用少量 Tailwind；**不改 `globals.css`**。
3. **勿做**：不改 `detail-tags.ts` / 标签保存 / 关联条目补取 / missing / 复盘列表 / `list-load.ts` / TagSelector / e2e / 其它页面。

## 执行步骤（按顺序，一步做完再做下一步）
1. `git checkout master && git pull origin master`（osxkeychain 挂起就用 `git -c 'credential.helper=!gh auth git-credential' pull origin master`），确认 HEAD 为 `eb33c9e` 或更新；`git checkout -b fix/lesson-detail-link-options-load-honesty`。**提交时只 add 本任务业务文件与本目录 PROGRESS.md**；其它未跟踪 `docs/handoff/*` 以及别的目录里未提交的 PROGRESS.md 改动保持不动。
2. 核对背景 1–3 是否属实，结果写入 PROGRESS.md。若已修好则说明并停止。
3. 新增 `lib/lessons/detail-link-options.ts` + 单测；再改 `lessons/[id]/page.tsx`。
4. 本地验证（仓库根目录）：
   - `corepack pnpm -C apps/web exec tsc --noEmit`
   - `corepack pnpm -C apps/web lint`
   - `corepack pnpm -C apps/web exec vitest run`（全量）
   记录退出码与 vitest 通过数（基线 **2047 passed / 2 skipped**，本任务应至少 +6）。不在本地跑 e2e。
5. 提交 → push → `gh pr create` → 等 CI 五项（verify / db-test / e2e-test / sw-e2e / collab-e2e）全绿 → `gh pr merge --squash --delete-branch` → 本地切回 master 并 pull。不 force push、不直推 master。每步追加 PROGRESS.md。CI 若失败：看日志修复后再推（普通 push），同一失败修两次仍不行就写 HANDOFF.md 退出。gh/GitHub API 偶发 EOF 属网络抖动，间隔重试即可。
6. **合并后不要再开只改 PROGRESS.md 的文档 PR**：合并后的最终状态写进本地 PROGRESS.md 即可（保持未提交），然后**退出进程**。

## 完成定义
- PR 已 squash 合并进 master，本地 master 已同步，进程已退出。
- 复盘详情页关联任务/阅读/笔记选项加载失败显示错误 + 重试，不再伪装成「没有任何可选条目」；失败时保留上次成功的下拉快照。
- 新增纯函数 + 单测；未改勿做清单里的文件。
- tsc / lint / vitest 全绿；CI 五项全绿。

## 额度/限流
若额度剩约 3% 或遇限流/配额报错：写 HANDOFF.md + PROMPT.md（含已完成步骤、未完成步骤、确切文件与命令）后退出，不要硬撑。
