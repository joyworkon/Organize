# PROGRESS — 工作台回顾日期输入 e2e 时序 flake 修复

## 2026-10-17

### 步骤 1：同步 master、建分支 ✅

- `git checkout master && git pull origin master` → Already up to date，HEAD = `536ddab`（#365，与任务书基线一致）。
- 已建分支 `test/dashboard-review-picker-layout-stable`。
- 工作区只有未跟踪的 `docs/handoff/*` 目录，不影响切分支。

### 步骤 2：核对「setViewportSize 后立即读布局」✅ 属实

`apps/web/e2e/dashboard-workflows.spec.ts:62-82`（用例「回顾日期输入遵循手机触控和桌面密度，最窄屏幕不溢出」）：

- 第 66 行 `await page.setViewportSize({ width, height: 844 })` 之后：
  - 第 67 行**立即** `await picker.boundingBox()`；
  - 第 68 行断言高度（44/32）；
  - 第 69 行**立即** `picker.evaluate(getComputedStyle(...).fontSize)`；
  - 第 70–71 行用同一份 `bounds` 断言 x 范围；
  - 第 72 行**立即** `page.evaluate(() => document.documentElement.scrollWidth)`；
  - 第 73–79 行（width < 768 分支）**立即**读三个按钮的 `boundingBox()` 再断言位置。
- 全程没有任何等待布局稳定的机制（无 `expect.poll` / `toPass` / `toBeVisible` 类的重试断言）。宽度序列 `[320, 390, 767, 768]` 中 767 → 768 恰好跨过 Tailwind `md`（768px）断点，输入框类名从 `h-11 w-full text-base` 切到 `md:h-8 md:w-auto md:text-sm`，布局重排是异步的，立即读 `scrollWidth` 可能读到重排中间态 —— 与 #362 CI 中 768px 轮读到 804 > 768 的失败吻合。

### 步骤 2 附加：768px（md）断点下是否有明显会持续超宽的元素（只看，未改）

检查了回顾视图整条渲染链，**未发现会持续超宽的元素**：

- `components/dashboard/review-view.tsx`
  - 日期输入框（:266-273）：`min-w-0` + `w-full md:w-auto`，md 下固有宽度 ~146px，不会撑破容器；
  - 按钮容器（:265）：`flex flex-wrap ... gap-1 md:justify-start`，可换行；
  - 各列表项文本均有 `truncate` / `min-w-0` 保护。
- `components/dashboard/dashboard-layout.tsx` + `app/globals.css`
  - `.dashboard-view-header`（globals.css:3396-3407）：`grid-template-columns: minmax(0, 1fr) auto`，标题列可收缩；
  - `.dashboard-content-grid` / `.dashboard-card`（:3412-3413）：均 `min-width: 0`；
  - `.dashboard-inline-metrics.metrics-4`（:3425 + :3454 容器查询）：列均 `minmax(0, 1fr)`；
  - 唯一的固定宽度 `.dashboard-chart { min-width: 460px }`（:3437）属于**统计视图**，不在回顾 tab 渲染，且外层 `.dashboard-chart-scroll { overflow-x: auto }`（:3436）隔离，不会扩大 `documentElement.scrollWidth`；
  - `.dashboard-view-switcher` 的 `grid-template-columns: auto minmax(0,1fr) 232px`（:3345）为粘性头部行，配合容器查询在小宽度切换布局，测试本身在 320/390/767 轮均通过，非 768 特有溢出源。

结论：768px 下无持续超宽元素，804 是重排中间态的瞬时读数，支持「时序 flake」判定，做最小修复（用例内等布局稳定）即可。

### 步骤 3：最小修复 ✅（只动 dashboard-workflows.spec.ts 第 62 行这一个用例）

改法（阈值/断言含义全部保持原值）：

- `setViewportSize` 后先 `await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)` 等不溢出（这就是「等布局稳定」的门）；
- 输入框高度：`await expect.poll(async () => (await picker.boundingBox())!.height).toBe(width < 768 ? 44 : 32)`；
- 字号：`await expect.poll(() => picker.evaluate((el) => getComputedStyle(el).fontSize)).toBe(width < 768 ? "16px" : "14px")`；
- 布局稳定后重新读一次 `bounds` 做 x 范围断言（≥ 0、x+w ≤ width）；
- `width < 768` 分支三个按钮（前一天/回到今天/后一天）的位置断言包进 `await expect(async () => { ... }).toPass()`；
- 加了一行中文注释说明跨 md 断点重排是异步的、阈值不变。

未做（按任务书禁止项）：未改任何阈值、未删宽度、未加 retry/slow/waitForTimeout、未动其它用例/其它 spec/playwright 配置/生产代码/CSS。

### 步骤 4：本地验证 ✅

- `corepack pnpm -C apps/web exec tsc --noEmit` → 退出码 0
- `corepack pnpm -C apps/web lint` → "No ESLint warnings or errors"，退出码 0（第一次在 apps/web 目录里带 `-C apps/web` 跑报 ENOENT，是 cwd 问题，回到仓库根目录重跑即过，非代码问题）
- 按任务书要求未在本地跑 e2e，交给 CI `e2e-test` job 验证。

### 下一步

步骤 5：提交（只 add `apps/web/e2e/dashboard-workflows.spec.ts`，`docs/handoff/*` 保持未跟踪）→ push → `gh pr create` → 等 CI 五项全绿 → squash 合并 → 同步 master。

### 步骤 5：提交 / PR / CI / 合并 ✅ 全部完成

- 提交 `37ba0b8`（`test(e2e): wait for layout to settle in review date picker breakpoint check`，只含 `apps/web/e2e/dashboard-workflows.spec.ts`，+12/-9），已 push。
- PR：https://github.com/joyworkon/Organize/pull/366（正文含问题、改法、不放宽阈值的理由）。
- CI 五项全绿，无需任何重跑：
  - verify 3m17s ✅
  - db-test 1m30s ✅
  - **e2e-test 6m57s ✅（关键项：修复后的用例在 768px 轮直接通过，未触发 retry，也未出现 poll 超时 → 证实是时序 flake 而非持续溢出）**
  - sw-e2e 4m9s ✅
  - collab-e2e 11m19s ✅
- `gh pr merge 366 --squash --delete-branch` → master 合并提交 `fa4e45b`，本地与远程特性分支均已删除（残留 remote-tracking ref 经 `git fetch --prune` 清理）。
- 已切回 master 并 `git pull`，HEAD = `fa4e45b`。

## 结论

任务完成，无遗留事项。`docs/handoff/*` 保持未跟踪。
