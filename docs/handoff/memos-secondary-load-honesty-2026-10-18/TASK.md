# 任务：速记页「标签筛选条」与「?memo= 深链定位」加载失败被静默吞掉（规划：五狗；执行：ZCode）

仓库 /Users/k/Documents/ZCode/Organize，基线 master `76dee59`（#396 已合并）。只做下面这件事，不要扩大范围。

## 背景
`docs/design/migration-plan.md` 测试矩阵「data & network」：失败可重试、不假装成功、状态配文字。#381–#396 已修完同类问题（最近：#396 画布资料面板搜索）。速记主列表（F03）已诚实处理，但 `apps/web/components/library/memos-view.tsx`（724 行）里还有两处次要加载被静默吞掉。

规划方核查（基线 `76dee59`）：

1. **标签计数**（约 266–285 行）：`fetch("/api/memos/tags")` 后 `if (!res.ok) return;`——非 2xx 时 `tagCounts` 保持 `[]`，标签筛选条（约 482 行 `tagCounts.length > 0 &&`）整条消失，用户会以为“没有标签”。
2. 同一 effect 的 `catch` 想“退回本地统计”，但 effect 依赖是 `[]`，闭包里的 `memos` 是挂载时的初始 `[]`，所以本地统计实际也是空——兜底形同虚设。
3. **深链定位**（约 236–262 行，`?memo=<id>` 不在列表时按 ID 补取）：404 有提示；但其它非 2xx `if (!res.ok) return;` 和网络异常 `catch { /* 静默 */ }` 都没有任何反馈，用户点了深链却什么都没发生。

## 目标
1. **新增纯函数**（建议路径）：`apps/web/lib/memos/tag-counts.ts` + `tag-counts.test.ts`（`lib/memos/` 已存在，勿改 `tags.ts` / `draft.ts` / `save-memo.ts`）。
   - `countMemoTagsLocally(memos: Array<{ tags?: string[] | null }>): Array<[string, number]>`：按数量降序、同数按 `localeCompare` 升序（与 `/api/memos/tags` 路由排序一致）。
   - `MEMO_TAG_COUNTS_FALLBACK_HINT` 常量，如 `"标签统计暂不可用，以下按已加载速记计数"`（可微调，中文、简短）。
   - 单测：空数组 → `[]`；多标签计数与排序（含同数按名称）；`tags` 为 null/undefined 的条目被跳过。
2. **组件改动**（仅 `memos-view.tsx`）：
   - 标签计数：`!res.ok` 与 `catch` 都进入“降级”状态（如 `tagCountsFallback: boolean`）；降级时标签条用 `countMemoTagsLocally(memos)` 基于**当前** memos 计算（`useMemo` 依赖 memos，修掉背景 2 的闭包问题），成功时用服务端结果。
   - 降级且本地计数非空时，标签条旁/上方显示一行小字提示（常量文案，`text-xs text-muted-foreground`）。降级且本地也为空时维持不显示标签条（此时页面本就没有带标签的已加载速记）。不加 toast。
   - 深链定位：非 404 的非 2xx 与网络异常都 `toast({ title: "无法定位该速记", description: "加载失败，请稍后重试", variant: "destructive" })`（文案可微调）；404 分支保持不变。
   - 样式用少量 Tailwind；**不改 `globals.css`**。
3. **勿做**：不改主列表加载 / 加载更多 / 保存·编辑·删除·转笔记逻辑、`/api/memos*` 路由、`lib/memos/tags.ts`、e2e 文件；不重构标签条布局；不扩到其它视图。

## 执行步骤（按顺序，一步做完再做下一步）
1. `git checkout master && git pull origin master`（osxkeychain 挂起就用 `git -c 'credential.helper=!gh auth git-credential' pull origin master`），确认 HEAD 为 `76dee59` 或更新；`git checkout -b fix/memos-secondary-load-honesty`。**提交时只 add 本任务业务文件与本目录 PROGRESS.md**；其它未跟踪 `docs/handoff/*` 保持未跟踪。
2. 核对背景 1–3 是否属实，结果写入 PROGRESS.md。若已修好则说明并停止。
3. 新增 `lib/memos/tag-counts.ts` + 单测；再改 `memos-view.tsx` 接线。
4. 本地验证（仓库根目录）：
   - `corepack pnpm -C apps/web exec tsc --noEmit`
   - `corepack pnpm -C apps/web lint`
   - `corepack pnpm -C apps/web exec vitest run`（全量）
   记录退出码与 vitest 通过数（基线 **2010 passed / 2 skipped**，本任务应至少 +3）。不在本地跑 e2e。
5. 提交 → push → `gh pr create` → 等 CI 五项（verify / db-test / e2e-test / sw-e2e / collab-e2e）全绿 → `gh pr merge --squash --delete-branch` → 本地切回 master 并 pull。不 force push、不直推 master。每步追加 PROGRESS.md。CI 若失败：看日志修复后再推（普通 push），同一失败修两次仍不行就写 HANDOFF.md 退出。

## 完成定义
- PR 已 squash 合并进 master，本地 master 已同步。
- 标签聚合失败时不再整条消失（有已加载带标签速记时按本地计数显示并配提示）；本地兜底基于当前 memos；深链补取失败有 toast。
- 新增纯函数 + 单测；未改 API / 主列表逻辑 / e2e / globals.css。
- tsc / lint / vitest 全绿；CI 五项全绿。

## 额度/限流
若额度剩约 3% 或遇限流/配额报错：写 HANDOFF.md + PROMPT.md（含已完成步骤、未完成步骤、确切文件与命令）后退出，不要硬撑。
