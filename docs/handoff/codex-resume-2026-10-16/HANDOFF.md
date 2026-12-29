# Codex 接手交接 · 2026-10-16 · 笔记编辑/状态

本文件由 Grok Bot（二狗委托）于 Mac mini 实盘核对后写入。**以本机 git 现状为准**，勿沿用未核验的口头 HEAD。

## 1. 目标与约束

### 目标
按 `docs/design/migration-plan.md` 继续正式 Codex 风格 UI / 可靠性逐模块接入。  
**下一模块优先：「笔记编辑/状态」**（阅读页与笔记列表首轮已合并）。

### 硬约束（摘自仓库 `AGENTS.md` + 既有设计合同）
- 仓库根：`/Users/k/Documents/ZCode/Organize`
- 包管理：只用 **pnpm**；Node ≥ 22.12
- **禁止直接 push `master`** / force push；一律 `feat|fix|docs|chore/...` 特性分支 → PR → CI 通过 → **squash merge** → 删分支 → 再 `pull` master
- 新工作开始前：`git checkout master && git pull origin master` 再开分支
- 视觉只动 CSS / 壳 / 样式 props；**不得为排版重建 TipTap 实例**
- 保持：`blockId`、document JSON、revision/mutation、保存队列、角色 RPC、ydoc 保存顺序
- **禁止**在编辑器祖先加 `transform` / `contain`（会导致 bubble / drag 坐标偏移）
- 稍后读保存继续走 `lib/reading/collect.ts` 的 `collectReadingItem`（本模块一般不碰，但勿顺手破坏）
- 保留用户内容色板、显式笔记模板、构思画布布局/交互合同
- 勿干扰用户本机已有开发服务（常见 3000）与旧静态提案（常见 3200）；隔离验证用自己的端口
- **文档与回复不得写入密钥 / token / `.env` 内容**

### 模型分工（用户已授权，沿用既有命名）
| 难度 | 模型（当前会话沿用名） | 典型用途 |
|---|---|---|
| 简单 UI / 局部修补 | **GPT-6 Luna** | 样式、ARIA、小补丁 |
| 实现与集成 | **GPT-6.1 Sol** | 功能修复、保存链路、测试 |
| 复杂审查 | **GPT-6 Astra** | 异步竞态、权限、冲突/协作边界 |

每次实际调用时向用户说明用了哪个模型；不要声称「主线程已自动切模型」。

### 额度与交接（权威副本：`~/.codex/AGENTS.md`）
- **注意**：仓库根 `AGENTS.md` **没有**额度专节；长期规则在 **`/Users/k/.codex/AGENTS.md`**。接手后应把同等规则自检进任务清单，必要时可提议同步进仓库 `AGENTS.md`（需单独 docs PR，勿夹带产品改动）。
- 有额度查询工具时：任务开始 / 大批量执行前 / 阶段结束 → 读 **五小时** 与 **周** 额度；`剩余% = 100 - usedPercent`
- 任一窗口接近 **~5%** → 提前准备交接；降至 **~3% 或更低** → **优先写交接 + 可复制 PROMPT**，停止新增耗时长工作
- 不自动兑换额度重置、不换号、不擅自向其他任务发消息
- 官方 Hooks（https://learn.chatgpt.com/docs/hooks）**没有**「额度降到 3%」事件；不得假装存在。可靠做法见下文「额度自强制方案」

## 2. 路径 / 分支 / HEAD（2026-10-16 实查）

| 项 | 实查结果 |
|---|---|
| 机器 | Kode Mac mini |
| 路径 | `/Users/k/Documents/ZCode/Organize` |
| 分支 | `master`（跟踪 `origin/master`） |
| HEAD 短 | `f6119f6` |
| HEAD 全 | `f6119f672696915a56735231e04682203da10e48` |
| 工作区 | **干净**（`git status --porcelain` 为空；交接目录为本步新建未提交文件） |
| 与远程 | **同步**（`ahead 0 / behind 0`） |
| remote | `https://github.com/joyworkon/Organize.git` |

### 与前序 Agent 声称的对照
| 声称 | 实查 |
|---|---|
| master HEAD `f6119f6`、干净 | **一致** |
| Mac mini 已与 origin 同步 | **一致** |
| 本轮已合并 #344/#345 资料库、#346/#347 阅读页、#348 笔记列表 | **一致**（见下节 PR） |
| 额度规则已在 `AGENTS.md` | **部分不符**：在 **`~/.codex/AGENTS.md`**，**不在**仓库根 `AGENTS.md` |
| 旧 Codex session `01a14037-71d6-77d0-9f3d-2c0c9d8e43cf` | **文件存在**：`~/.codex/sessions/2026/10/15/rollout-2026-10-15T11-38-57-01a14037-71d6-77d0-9f3d-2c0c9d8e43cf.jsonl`（约 24MB，mtime 2026-10-16） |

## 3. 已完成（本轮及相关前置，均已进 master）

按 merge 时间（UTC，合并日均为 2026-10-16）：

| PR | squash 到 master | 摘要 |
|---|---|---|
| [#344](https://github.com/joyworkon/Organize/pull/344) | `b4f1059` | 资料库搜索连线、tab 键盘语义、保存失败保稿 |
| [#345](https://github.com/joyworkon/Organize/pull/345) | `077c7b8` | 资料库账号边界、首屏失败重试、异步请求顺序保护 |
| [#346](https://github.com/joyworkon/Organize/pull/346) | `8e181b3` | 阅读进度真正落库、状态失败不误显示、加载失败重试、切换残留清理 |
| [#347](https://github.com/joyworkon/Organize/pull/347) | `a0f599b` | 只读分享不回写进度、按 id 删高亮、笔记入口去重 |
| [#348](https://github.com/joyworkon/Organize/pull/348) | `f6119f6`（当前 HEAD） | 笔记列表加载失败重试；移动写库完成后再广播刷新树/列表 |

更早：`#342` 全站正式 UI、`#343` 工作台可靠性（账号/全天日期等）。  
上轮资料库交接目录仍在：`docs/handoff/library-2026-10-16/`（当时 HEAD 为 `70cdb39`，补丁候选；**产品侧后续已由 #344/#345 合并，勿再把该交接当未合代码基线**）。

## 4. 未完成 / 已知问题（接手时如实登记，勿假装已修）

### 迁移计划上的「下一模块」
- **笔记编辑/状态**（`migration-plan.md` 责任表）：  
  `apps/web/app/(main)/notes/[id]/page.tsx`  
  `components/editor/tiptap-editor.tsx`、`bubble-toolbar.tsx`、`editor-popover.tsx`  
  `lib/notes/note-save-session.ts`、`hooks/use-note-session.ts`  
  页面规格见 `docs/design/page-specs.md`「笔记编辑」行（dirty/saving/saved/offline/error/conflict；owner/editor/viewer；离线创建队列；切笔记不串稿）。

### 笔记列表首轮 (#348) 之后仍开放（前序口述，需接手时再实盘确认是否仍复现）
- 跨 tab **并发新建笔记**（真正修需要 DB 约束/幂等，勿只做 UI 糊弄）
- 列表：**拖动分组** / **自动归组** / **标签条**相关体验
- **置顶 / 收藏**失败提示是否如实
- **并发移动**边角（#348 已修「写前广播」主路径；并发/多端仍可能要查）
- 阅读页之后、笔记编辑之外的后续模块（待办、画布、历史/冲突/评论、设置等）按 migration-plan 阶段 4–5 排队，**本轮不要扩 scope**

### 长期真机/原生未冒称通过
- iOS Safari / Android 软键盘与 safe-area、Tauri 双窗/拖拽、真实上传/AI、真实多人并发——沿用 adoption-report 边界。

## 5. 验证结果（本交接作者做了什么 / 没做什么）

**已做：**
- 本地 `git`：分支、HEAD、status、最近提交、`ahead/behind`、session 文件存在性
- `gh pr list` 核对 #344–#348 已 merged 且 tip = `f6119f6`
- 阅读 `migration-plan.md`、仓库 `AGENTS.md`、`~/.codex/AGENTS.md`、`docs/handoff/library-2026-10-16/*`
- 确认笔记编辑关键路径文件存在
- 查阅官方 Hooks 文档：无「quota→3%」事件

**未做（留给 Codex 接手）：**
- 未跑 tsc / vitest / e2e / 浏览器审计
- 未改产品代码、未开 PR、未 push
- 未读取 `.env.local` 或任何密钥

## 6. PR 列表（本轮相关）

见第 3 节。当前 **无进行中的笔记编辑 PR**；接手应从最新 `master`（`f6119f6`）新建 `feat/...` 或 `fix/notes-edit-...`。

## 7. 可执行下一步（优先顺序）

1. **读本目录** `HANDOFF.md` + `PROMPT.md`，再读 `AGENTS.md`、`DESIGN.md`、`docs/design/migration-plan.md`、`page-specs.md`、`adoption-report.md`。
2. **查额度**（五小时 + 周），记录 `usedPercent` / 剩余%。
3. `git checkout master && git pull`，确认仍为 `f6119f6`（或更新后的 tip），再建特性分支。
4. **审计笔记编辑页**：保存态文案是否撒谎、账号切换是否串稿、冲突/离线/只读角色、bubble 定位、手机 320/390 溢出与触控、标题/正文 IME、未保存切页。
5. 按难度派 **Luna / Sol / Astra**；修最小可合并范围 → 本地 tsc/lint/test → 必要 e2e（editor-layout / block-interaction / collab 按配置）→ PR → CI → squash。
6. 额度近 5%/≤3% 时按规则写新交接，停止扩 scope。

### 建议的额度自强制方案（无专用 Hook 时）
官方事件仅有：`SessionStart`、`UserPromptSubmit`、`PreToolUse`、`PostToolUse`、`Stop`、`SubagentStop`、`PreCompact`/`PostCompact`、`SessionEnd`、`Interrupt` 等——**没有 quota 阈值事件**。

可行组合（任选并写入自检，勿声称已装「3% Hook」）：
1. **任务边界强制查额度**：每个阶段开始 / 大批改文件或长测前 / 阶段结束，用现有额度查询工具读两窗口；把结果写进进度回复。
2. **自检清单**：在 `Stop` / 阶段小结时勾选「已查额度？剩余是否 ≤5%/≤3%？若是是否已写交接？」
3. **长任务中途抽查**：预计 >30–60 分钟的实现/测试，中段再查一次，避免冲到 2% 才发现。
4. **文档化**：保持 `~/.codex/AGENTS.md`；可选把同文案同步进仓库 `AGENTS.md`（单独 docs PR）。
5. **可选 Hook 辅助（非额度事件）**：例如 `SessionStart` / `UserPromptSubmit` 注入一段 developer 提醒「先查额度」；`Stop` 钩子可提醒「若剩余≤3% 先写 handoff」——这只是提示，**不能**替代真实查询，也**不能**保证精确卡在 3%。

## 8. 旧会话与交接约定

- 旧 Codex session id：`01a14037-71d6-77d0-9f3d-2c0c9d8e43cf`
- 本地 rollout：`~/.codex/sessions/2026/10/15/rollout-2026-10-15T11-38-57-01a14037-71d6-77d0-9f3d-2c0c9d8e43cf.jsonl`
- 交接约定目录：`docs/handoff/`（本目录为 `codex-resume-2026-10-16/`）
- 可复制提示词：同目录 `PROMPT.md`

## 9. 交接完成标准

- [x] 本目录存在 `HANDOFF.md` + `PROMPT.md`
- [x] HEAD/分支/清洁度与实盘一致
- [x] 无密钥
- [ ] 产品修复与验证：留给接手 Codex（本文件不宣称完成）
