# Organize 项目级功能模块化架构研究报告（REPORT-gemini）

> **调研日期**：2026-10-31  
> **角色视角**：资深全栈架构师（独立代码审计与架构推演）  
> **报告性质**：只读架构调研（严格基于当前代码库实证分析，不依赖任何历史报告）  
> **核心命题**：将笔记、任务、日历、构思画布、资料库（稍后读/速记/文件/合集）等从「固定内置菜单」改造为「项目层面平级并列、用户按需安装/卸载、单模块可选服务器或纯本地存储、跨模块深度数据共享与联动、且脱离左侧固定列表束缚」的模块化工作台架构。

---

## 一页结论（含可行性判断）

### 1. 核心定性结论：**有条件可行（分阶段推进可行，一步到位全量「任意模块混合存储 + 强事务跨模块联动」存在架构硬伤）**

Organize 当前是一套**以 Supabase Postgres 为单一事实源（94 个迁移文件、33 张备份核心表、深度依赖 PL/pgSQL 跨表事务 RPC 与外键触发器）**的单体全栈应用。
- **把功能做成「平级按需安装/卸载 + 脱离左侧固定列表的新导航形态 + 模块间数据联动」**：在产品与前端架构上**完全可行（难度 M）**。
- **让每个模块独立选择「存服务器 vs. 仅存本地并备份」，且「模块 A 在服务器、模块 B 在本地时依然保持双向实时联动（如笔记内嵌任务、画布引用速记、任务自动进日历）」**：这是整套需求中**最大的架构硬伤（难度 L/XL）**。如果不解除现有 Postgres 跨表事务 RPC 与外键强约束，混合存储会直接导致数据库报错或事务回滚；必须把跨模块关系从「数据库层外键 + 跨表原子 RPC」重构为**「客户端联邦查询层 + 松耦合 URI 实体引用（EntityRef）+ 快照降级」**，才能落地。

### 2. 三维可行性速览表

| 评估维度 | 结论 | 核心依据（已读代码实证） | 最大硬伤 / 必解前提 |
| :--- | :--- | :--- | :--- |
| **产品形态可行性**<br>（平级模块、按需安装、去左侧列表化） | **可行** | 笔记、资料库、画布、待办在 UI 上已是平级路由（[`sidebar.tsx`](file:///Users/k/Documents/ZCode/Organize/apps/web/components/layout/sidebar.tsx)、[`app/(main)`](file:///Users/k/Documents/ZCode/Organize/apps/web/app/(main))）；画布、笔记标签页已有局部动态挂载模式。 | **「真模块 vs. 视图模块」边界需理清**：日历（`/tasks/calendar`）与任务（`/tasks`）共用同一张 `tasks` 表和同一个 [`useTaskRepository`](file:///Users/k/Documents/ZCode/Organize/apps/web/lib/tasks/repository.ts)；稍后读/速记/文件共用 `/library` 统一视图 RPC。日历应定义为依赖 `tasks` 数据源的「视图模块」而非独立存储模块。 |
| **技术架构可行性**<br>（注册表、路由/热键/命令面板生命周期、桌面/移动壳同步） | **有条件可行** | 命令面板已有 [`commandRegistry`](file:///Users/k/Documents/ZCode/Organize/apps/web/lib/commands/registry.ts)；插件系统已有 [`usePluginStore`](file:///Users/k/Documents/ZCode/Organize/apps/web/lib/plugin/store.ts)。但目前 8 处入口（侧栏、热键、命令面板搜索、快速新建、工作台、移动端、Tauri 托盘/刘海屏、回收站）全部硬编码。 | **隐式后台请求耦合**：[`Sidebar`](file:///Users/k/Documents/ZCode/Organize/apps/web/components/layout/sidebar.tsx#L140-L176) 挂载即无条件拉取全量 `tasks`、`tags`、`notes` 树；[`CommandPalette`](file:///Users/k/Documents/ZCode/Organize/apps/web/components/command-palette.tsx#L204-L280) 搜索无条件并发查 6 张表；Tauri [`ReminderPoller`](file:///Users/k/Documents/ZCode/Organize/apps/web/components/desktop/reminder-poller.tsx) 后台轮询任务。不抽离统一 `ModuleRegistry`，卸载模块只藏按钮无法阻断后台请求。 |
| **数据、存储与权限可行性**<br>（单模块可选服务器/纯本地、跨存储联动、协作与备份） | **有条件可行**<br>*(有硬伤限制)* | 目前除画布草稿用 IndexedDB（[`lib/canvas/draft.ts`](file:///Users/k/Documents/ZCode/Organize/apps/web/lib/canvas/draft.ts)）外，无持久本地数据库；备份恢复（[`lib/backup/restore.ts`](file:///Users/k/Documents/ZCode/Organize/apps/web/lib/backup/restore.ts)）强校验 33 张表外键完整性并走 `restore_backup_v2_full` 整库替换 RPC。 | **硬伤 1（跨表事务）**：笔记保存走 [`save_note_with_tasks_v2`](file:///Users/k/Documents/ZCode/Organize/supabase/migrations/065_collaboration_save_rpc_v2.sql) 在 PG 事务内同时锁 `notes` 与 `tasks` 表，若笔记在云端、任务在本地，该 RPC 无法工作。<br>**硬伤 2（权限与协作）**：纯本地模块无法参与 `apps/collab-server`（Yjs 服务端鉴权 RPC）及多端 Web Push 提醒。<br>**硬伤 3（整库备份合同）**：现有 v9 备份强要求 33 表齐全且外键闭合，需拆分为「云端备份包 + 本地模块独立备份包 + 软引用校验」。 |

### 3. 核心架构建议（一句话路线图）
**不要走「动态加载第三方 JS 包」的重型插件老路，采用「编译期内置官方模块包 + 运行时 `ModuleManifest` 微内核注册表 + 统一 `EntityRef` 软引用契约（全面推广构思画布 `sourceRef` 模式）+ Repository 存储驱动层（Supabase Driver / IndexedDB Driver）」的渐进路线**；导航上推荐**「自适应顶栏 Dock / 胶囊切换器 + 通用多模块工作区标签页（Universal Tabs）+ `⌘K` 模块启动器」**替代固定左侧栏。

---

## 1. 现状盘点（基于源码逐项核对）

> 以下所有结论均标注 `[已读代码确认]`，并附带源码精确路径与行号。

### 1.1 功能入口如何定义（8 大入口耦合点核对）

`[已读代码确认]` 当前 Organize **没有统一的顶层模块注册表**。每新增或隐藏一个项目级功能，目前散落在以下 **8 个独立入口** 中各自硬编码：

1. **主布局容器（[`apps/web/app/(main)/layout.tsx`](file:///Users/k/Documents/ZCode/Organize/apps/web/app/(main)/layout.tsx#L19-L64)）**：
   - 无条件挂载 `<MobileNavigation />`、`<PluginBootstrap />`、`<Sidebar />`、`<GlobalHotkeys />`、`<CommandPalette />`、`<NoteTabsBar />`、`<NoteTabsOwnerBridge />`、`<QuickAdd />`、`<ShareBridge />`、`<QuickSaveBridge />`、`<UpdaterBridge />`、`<ReminderPoller />`。
   - 其中 [`NoteTabsBar`](file:///Users/k/Documents/ZCode/Organize/apps/web/components/notes/note-tabs-bar.tsx#L19-L22) 内部写死了 `pathname.startsWith("/notes/")` 才渲染，属于笔记模块专属的多标签栏。
2. **桌面端左侧栏（[`apps/web/components/layout/sidebar.tsx`](file:///Users/k/Documents/ZCode/Organize/apps/web/components/layout/sidebar.tsx#L73-L103)）**：
   - 静态常量数组 `navItems` 硬编码了 7 个一级入口：`/`（工作台）、`/library`（资料库）、`/notes`（笔记）、`/canvas`（画布）、`/tasks`（待办）、`/trash`（垃圾箱）、`/settings`（设置）。
   - 动态拼接项：`favoritesNavItem`（`/favorites` 收藏夹）、`sharedNavItem`（`/shared` 共享给我，由 `useHasSharedNotes` 控制）、`spacesNavItem`（`/spaces` 团队空间，由 `useHasTeamWorkspaces` 控制）。
   - **隐藏的数据预取耦合（[`sidebar.tsx#L140-L176`](file:///Users/k/Documents/ZCode/Organize/apps/web/components/layout/sidebar.tsx#L140-L176)）**：`Sidebar` 组件在顶层直接调用了 `useTaskRepository()`（一挂载就拉取全量 `tasks`、`task_lists`、`task_tags`、`tags` 及 `list_trashed_tasks` RPC！）、`useAllTags()`、以及在展开或处于 `/notes` 时调用 `loadNoteTree()` 与 `useNoteGroups()`。即便用户只用笔记不用任务，侧边栏也会全量拉取任务表数据。
3. **命令面板（[`apps/web/components/command-palette.tsx`](file:///Users/k/Documents/ZCode/Organize/apps/web/components/command-palette.tsx#L39-L51) + [`lib/commands/registry.ts`](file:///Users/k/Documents/ZCode/Organize/apps/web/lib/commands/registry.ts)）**：
   - 虽然已有轻量级响应式注册表 `commandRegistry`（基于 `useSyncExternalStore`），但 `NAV_ITEMS`（11 个跳转项）写死在 `command-palette.tsx` 文件顶部，在 `useEffect` 中批量注册。
   - **全局搜索硬编码（[`command-palette.tsx#L204-L280`](file:///Users/k/Documents/ZCode/Organize/apps/web/components/command-palette.tsx#L204-L280)）**：`performSearch()` 硬编码了 `Promise.all` 并发查询 6 类数据源：`reading_items`、`notes`（或 `search_notes` RPC）、`tasks`、`lessons`、`tags`、`memos`。
   - **快速新建硬编码（[`command-palette.tsx#L533-L579`](file:///Users/k/Documents/ZCode/Organize/apps/web/components/command-palette.tsx#L533-L579)）**：硬编码了「添加链接到稍后读（`collectReadingItem`）」「新建笔记（`createNewNote`）」「新建构思画布（`createCanvas`）」三个动作。
4. **全局热键（[`apps/web/components/layout/global-hotkeys.tsx`](file:///Users/k/Documents/ZCode/Organize/apps/web/components/layout/global-hotkeys.tsx#L8-L35)）**：
   - `GOTO_ROUTES` 字典硬编码了 14 组 `G + 键` 跳转（`g h` 工作台、`g i`/`g l` 资料库、`g n` 笔记、`g c` 画布、`g d` 待办、`g e` 经验、`g m` 速记、`g g` 图谱、`g f` 收藏夹、`g t` 标签、`g r` 回收站、`g s` 设置、`g p` 插件）。
   - `PAGE_SHORTCUTS` 硬编码了按路径前缀匹配的提示说明。
5. **全局快速捕捉弹窗与悬浮球（[`apps/web/components/quick-add.tsx`](file:///Users/k/Documents/ZCode/Organize/apps/web/components/quick-add.tsx#L22-L120)）**：
   - 绑定 `⌘N` 及右下角 FAB 按钮。内部硬编码了 4 种捕捉模式：`memo`（调 `POST /api/memos`）、`url`（调 `collectReadingItem`）、`task`（直插 `supabase.from("tasks").insert`）、`note`（直插 `supabase.from("notes").insert`），以及 `detectCapture` 智能分流器。
6. **移动端导航与顶栏（[`apps/web/lib/navigation/mobile.ts`](file:///Users/k/Documents/ZCode/Organize/apps/web/lib/navigation/mobile.ts#L10-L163) + [`components/layout/mobile-navigation.tsx`](file:///Users/k/Documents/ZCode/Organize/apps/web/components/layout/mobile-navigation.tsx)）**：
   - `MOBILE_DESTINATIONS` 硬编码了 5 个主目的地：`home`（`/`）、`library`（`/library`）、`notes`（`/notes`）、`tasks`（`/tasks`）、`memos`（`/library?view=memos`），并将最近访问路径保存在 `sessionStorage("organize:mobile-locations")`。
   - `mobilePageTitle()` 与 `mobileCreateAction()` 按路由前缀硬编码了顶栏标题与右上角 `+` 按钮动作（如 `/notes` 触发新建笔记、`/tasks` 触发 `organize:new-task` 事件、`/canvas` 触发 `createCanvas`）。
7. **Tauri macOS 桌面壳与刘海激发器（[`desktop/src-tauri/src/main.rs`](file:///Users/k/Documents/ZCode/Organize/desktop/src-tauri/src/main.rs) + [`components/desktop/notch/notch-panel.tsx`](file:///Users/k/Documents/ZCode/Organize/apps/web/components/desktop/notch/notch-panel.tsx) + [`reminder-poller.tsx`](file:///Users/k/Documents/ZCode/Organize/apps/web/components/desktop/reminder-poller.tsx)）**：
   - Rust 托盘菜单（[`main.rs#L172-L209`](file:///Users/k/Documents/ZCode/Organize/desktop/src-tauri/src/main.rs#L172-L209)）硬编码了 `"memos"`（跳转 `/memos`）、`"capture"`（展开刘海屏）。
   - Deep Link 解析器 `deep_link_path()`（[`main.rs#L99-L119`](file:///Users/k/Documents/ZCode/Organize/desktop/src-tauri/src/main.rs#L99-L119)）硬编码仅识别 `organize://note/<id>` 与 `organize://task/<id>`。
   - 刘海屏面板 [`NotchPanel`](file:///Users/k/Documents/ZCode/Organize/apps/web/components/desktop/notch/notch-panel.tsx#L140-L210) 硬编码拉取 `/api/memos?limit=3` 与 `supabase.from("tasks")` 今日/逾期任务，并硬编码 5 个快捷入口（速记、稍后读、笔记、待办、设置）。
   - [`ReminderPoller`](file:///Users/k/Documents/ZCode/Organize/apps/web/components/desktop/reminder-poller.tsx#L65-L95) 在桌面壳内每 5 分钟无条件轮询 `/api/tasks/due-soon`。
8. **Capacitor 移动端系统分享桥（[`apps/web/components/mobile/share-bridge.tsx`](file:///Users/k/Documents/ZCode/Organize/apps/web/components/mobile/share-bridge.tsx) + [`app/(main)/share-target/page.tsx`](file:///Users/k/Documents/ZCode/Organize/apps/web/app/(main)/share-target/page.tsx)）**：
   - 接收系统级文本/URL 分享并路由至稍后读收集链路 `collectReadingItem`。

---

### 1.2 各顶层功能的路由、数据表、API、Store 与核心组件全景表

`[已读代码确认]` 下表完整盘点了当前代码库中的所有功能域及其底层资产：

| 功能模块（及当前定位） | 路由（`apps/web/app/(main)`） | 核心 Supabase 表（含迁移号） | 核心 API 路由 / RPC | 前端状态 / Repository | 核心组件目录 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **笔记 (Notes)**<br>*默认核心模块* | `/notes`<br>`/notes/[id]`<br>`/shared`（共享给我）<br>`/spaces`（团队空间） | `notes` (001/023/025/066)<br>`note_versions` (010)<br>`note_comment_threads` / `note_comments` / `note_suggestions` (004)<br>`note_tags` (005)<br>`note_groups` / `note_group_members` (094)<br>`note_links` (078 派生索引)<br>`note_ydocs` (067 协作 CRDT)<br>`synced_blocks` (027) | `/api/notes/[id]/versions`<br>`/api/notes/[id]/comments`<br>`/api/notes/[id]/suggestions`<br>`/api/notes/move-blocks`<br>`/api/synced-blocks`<br>RPC: `save_note_with_tasks_v2` (065)<br>RPC: `get_note_backlinks_v2` (078)<br>RPC: `search_notes` (036) | `useOpenTabsStore` (`localStorage` 持久化打开的笔记标签页)<br>`useNoteGroups` (`lib/notes/groups.ts`)<br>本地草稿: `lib/notes/local-draft.ts` | `components/editor/*`<br>`components/notes/*` |
| **数据库块 (Databases)**<br>*当前内嵌于笔记，有独立表* | 无独立一级页面（挂载于 TipTap `databaseBlock` 节点） | `db_databases` (028/056)<br>`db_rows` (028/056) | `/api/databases`<br>`/api/databases/[id]`<br>`/api/databases/[id]/rows` | 组件内部 state + fetch | `components/editor/database-block.tsx` |
| **任务清单 (Tasks)**<br>*待办工作台主 Tab* | `/tasks`<br>`/tasks/[id]`<br>`/tasks/search` | `tasks` (012/033/040/041/059)<br>`task_lists` (033)<br>`task_checklists` (013)<br>`task_tags` (012)<br>`task_dependencies` (041)<br>`task_reminders` (039)<br>`task_attachments` / `task_activities` / `task_templates` (033)<br>`task_item_refs` (030 笔记任务行绑定) | `/api/tasks/due-soon`<br>`/api/cron/task-reminders`<br>RPC: `update_task_atomic` (059)<br>RPC: `list_trashed_tasks` (038) | [`useTaskRepository`](file:///Users/k/Documents/ZCode/Organize/apps/web/lib/tasks/repository.ts)（内存 State + 乐观更新 + 离线队列 `task-queue.ts`） | `components/tasks/*` |
| **日历 (Calendar)**<br>*待办工作台子 Tab* | `/tasks/calendar` | **无独立表**，100% 复用 `tasks` 表（`due_date`, `schedule_start_at`, `schedule_end_at`, `all_day`, `recurrence_rule`, `series_id`） | 复用 `update_task_atomic` RPC 与 `tasks` 表 CRUD | 100% 复用 [`useTaskRepository`](file:///Users/k/Documents/ZCode/Organize/apps/web/lib/tasks/repository.ts) + `lib/tasks/calendar-utils.ts` | `app/(main)/tasks/calendar/page.tsx`<br>`components/tasks/task-workspace-tabs.tsx` |
| **倒数日 (Countdown)**<br>*待办工作台子 Tab* | `/tasks/countdown` | `countdown_days` (034) | 客户端直连 `supabase.from("countdown_days")` | 页面级 state (`app/(main)/tasks/countdown/page.tsx`) | `app/(main)/tasks/countdown/page.tsx` |
| **经验沉淀 (Lessons)**<br>*待办工作台子 Tab* | `/tasks/lessons`<br>`/lessons/[id]` | `lessons` (012)<br>`lesson_tags` (012) | 客户端直连 `supabase.from("lessons")` | 页面级 state | `app/(main)/tasks/lessons/page.tsx`<br>`app/(main)/lessons/[id]/page.tsx` |
| **构思画布 (Idea Canvas)**<br>*独立一级模块* | `/canvas`<br>`/canvas/[id]` | `canvas_documents` (085) | `/api/canvases`<br>`/api/canvases/[id]`<br>RPC: `canvas_document_patch` (085 CAS 乐观锁) | `canvas-store.ts`<br>`lib/canvas/repository.ts`<br>IndexedDB 草稿: `lib/canvas/draft.ts` | `components/canvas/*` |
| **资料库 - 稍后读 (Reading)**<br>*资料库视图之一* | `/library` (`?view=reading`)<br>`/library/[id]`<br>`/inbox` (重定向至 `/library`) | `reading_items` (001/020)<br>`item_tags` (001)<br>`highlights` (014/042)<br>`digest_sources` (093) | `/api/scrape`<br>`/api/library`<br>`/api/digest/*`<br>RPC: `library_items` (089)<br>RPC: `convert_highlight_reference` (042) | `collectReadingItem` (`lib/reading/collect.ts`) | `app/(main)/library/*`<br>`components/reading/*` |
| **资料库 - 速记 (Memos)**<br>*资料库视图之一* | `/library?view=memos`<br>`/memos` (重定向) | `memos` (055)<br>`memo_notes` (075 速记转笔记映射) | `/api/memos`<br>`/api/memos/[id]`<br>`/api/memos/[id]/convert-to-note` | `lib/memos/conversions.ts`<br>离线队列: `memo-queue.ts` | `components/memos/*`<br>`app/(main)/library/page.tsx` |
| **资料库 - 导入文件 (Files)**<br>*资料库视图之一* | `/library?view=files` | `import_tasks` (090)<br>`import_files` (090/091) | `/api/imports/*`<br>Storage: `import-files` bucket | 页面级 state + fetch | `app/(main)/library/page.tsx` |
| **资料库 - 合集 (Collections)**<br>*资料库视图之一* | `/library?view=collections` | `collections` (092)<br>`collection_items` (092) | `/api/collections/*` | 页面级 state + fetch | `app/(main)/library/page.tsx` |
| **知识图谱 (Graph)**<br>*聚合可视化视图* | `/graph` | **无独立表**，实时读取 `notes` (`content`, `parent_note_id`) 与 `tasks` + `task_dependencies` | 客户端直查 `notes`、`tasks`、`task_dependencies` | `buildGraphData` (`lib/graph/build-graph.ts`) | `app/(main)/graph/page.tsx` |
| **工作台 (Workbench / Hub)**<br>*聚合首页* | `/` (`?view=today\|review\|stats`) | **无独立表**，聚合查询 `tasks`、`reading_items`、`notes`、`memos`、`highlights` | 客户端并发查询 + `/api/memos` | `TodayView` / `ReviewView` / `StatsView` | `components/dashboard/*` |
| **横切底座设施**<br>*标签/收藏/分享/回收站/备份/插件* | `/tags`, `/favorites`, `/trash`, `/plugins`, `/settings` | `tags` (001), `favorites` (016), `shares` (006/071), `plugins` (001), `workspaces` / `resource_acl` (063) | `/api/trash` (`list_trash` / `mutate_trash` 086)<br>`/api/plugins`<br>RPC: `restore_backup_v2_full` (091) | `useAllTags` (`components/tags/use-tags.ts`)<br>`usePluginStore` (`lib/plugin/store.ts`) | `components/tags/*`<br>`lib/trash/*`<br>`lib/backup/*` |

---

### 1.3 已有的跨模块数据共享与联动机制（3 种耦合形态实证）

`[已读代码确认]` 当前代码库中，模块间并不是简单的「URL 超链接跳转」，而是已经存在 **3 种不同深度的跨模块数据共享模式**——这直接决定了模块化拆分与本地/云端混合存储的可行性边界：

#### 模式一：同表多视图共享（零阻抗，强绑定）
- **任务 (`Tasks`) ↔ 日历 (`Calendar`)**：
  - 两者在 [`app/(main)/tasks/layout.tsx`](file:///Users/k/Documents/ZCode/Organize/apps/web/app/(main)/tasks/layout.tsx) 下共用顶部导航 [`TaskWorkspaceTabs`](file:///Users/k/Documents/ZCode/Organize/apps/web/components/tasks/task-workspace-tabs.tsx)，底层完全读写同一张 `public.tasks` 表和同一个前端 Hook [`useTaskRepository`](file:///Users/k/Documents/ZCode/Organize/apps/web/lib/tasks/repository.ts)。
  - 在任务列表给任务设 `due_date` 或 `schedule_start_at`，日历视图立即可见；在日历拖拽排期，调用的也是 `useTaskRepository.scheduleTask()`。
- **资料库 (`Library`) 统一时间线 ↔ 稍后读 (`Reading`) + 速记 (`Memos`)**：
  - 迁移 [`089_library_unified_query.sql`](file:///Users/k/Documents/ZCode/Organize/supabase/migrations/089_library_unified_query.sql) 定义了 `public.library_items(...)` Postgres RPC，在数据库服务端对 `reading_items` 与 `memos` 执行 `UNION ALL` 并做游标分页。

#### 模式二：数据库级外键 + PL/pgSQL 跨表原子事务 RPC（强耦合！模块化与分库存储的最大阻碍）
1. **笔记 (`Notes`) ↔ 任务 (`Tasks`) 双向原子同步**：
   - **数据库表结构**：`tasks.note_id` 外键指向 `notes(id)`（029）；`task_item_refs` 表（030）记录笔记内 TipTap `taskItem` 节点（`task_item_id`）与 `tasks(id)` 的映射，且 `tasks` 表有 `reference_managed` 与 `sync_version` 字段。
   - **保存时跨表事务（[`065_collaboration_save_rpc_v2.sql`](file:///Users/k/Documents/ZCode/Organize/supabase/migrations/065_collaboration_save_rpc_v2.sql)）**：每次保存笔记调用 `save_note_with_tasks_v2` RPC 时，Postgres 在**同一个数据库事务**中：
     1. `SELECT ... FROM public.notes WHERE id = p_note_id FOR UPDATE` 锁定笔记行并校验 `p_expected_revision`；
     2. 遍历 `p_task_bindings`，`SELECT ... FROM public.tasks WHERE id = v_task_id FOR UPDATE` 锁定关联任务行，校验 `sync_version`，并直接 UPDATE `tasks` 表的 `title` 和 `status`；
     3. 调用 `public.extract_task_items(p_content)` 解析笔记 JSONB，重建 `task_item_refs`；
     4. 将笔记中已删除且 `reference_managed = true` 的关联任务自动软删除（`deleted_at = now(), deleted_reason = 'orphaned'`）。
   - **UI 双向感知**：笔记页顶部 [`linked-task-banner-load.ts`](file:///Users/k/Documents/ZCode/Organize/apps/web/lib/notes/linked-task-banner-load.ts) 查询关联的 `tasks` 渲染状态条；任务详情页 [`task-linked-content.tsx`](file:///Users/k/Documents/ZCode/Organize/apps/web/components/tasks/task-linked-content.tsx) 调用 `get_linked_content_states` RPC（042）查询关联的 `notes` 与 `highlights`。
2. **稍后读高亮 (`Highlights`) ↔ 笔记 (`Notes`) / 任务 (`Tasks`)**：
   - 迁移 [`042_highlight_reference_links.sql`](file:///Users/k/Documents/ZCode/Organize/supabase/migrations/042_highlight_reference_links.sql) 在 `highlights` 表上定义了 `BEFORE INSERT OR UPDATE` 触发器 `validate_highlight_reference()`（强制校验目标 `note_id` 和 `task_id` 存在于对应表且同属一个 `user_id`），并通过 `convert_highlight_reference` RPC 在单事务内创建笔记/任务并回写 `highlights`。
3. **笔记 (`Notes`) ↔ 笔记 / 稍后读 (`Reading`) 反链索引**：
   - 迁移 [`078_note_links_index.sql`](file:///Users/k/Documents/ZCode/Organize/supabase/migrations/078_note_links_index.sql) 在 `notes` 表上挂载了 `AFTER INSERT OR UPDATE OF content` 触发器 `sync_note_links()`，在数据库层用正则扫描 JSONB 中的 `/notes/<uuid>` 与 `/library/<uuid>` 写入 `note_links` 表；查询反链时 `get_note_backlinks_v2` RPC 会调用 `public.resource_role('note', n.id)` 校验阅读权限。
4. **速记 (`Memos`) → 笔记 (`Notes`) 转化追踪**：
   - `memo_notes` 表（075）通过外键同时指向 `memos(id)` 与 `notes(id)`，[`lib/memos/conversions.ts`](file:///Users/k/Documents/ZCode/Organize/apps/web/lib/memos/conversions.ts) 据此查询某条速记已转化出的笔记列表。
5. **经验 (`Lessons`) ↔ 任务 / 稍后读 / 笔记**：
   - `lessons` 表（012）直接持有 `task_id`、`reading_item_id`、`note_id` 三个外键列。
6. **导入文件 (`Import Files`) ↔ 稍后读 (`Reading`) & 合集 (`Collections`)**：
   - `import_files`（091）通过复合外键 `(reading_item_id, user_id)` 关联 `reading_items`；`collection_items`（092）通过多态外键关联 `reading_item_id`、`memo_id`、`import_file_id`。

#### 模式三：应用层松耦合「软引用 + 快照 + 状态探针」（极具参考价值的解耦范式！）
- **构思画布 (`Idea Canvas`) → 稍后读 (`Reading`) / 速记 (`Memos`)**：
  - 在 [`lib/canvas/source-ref.ts`](file:///Users/k/Documents/ZCode/Organize/apps/web/lib/canvas/source-ref.ts) 中，画布元素不建数据库外键，而是把引用存在画布 JSONB 的 `sourceRef: { kind: "reading" | "memo", id: string, title?: string, excerpt?: string, url?: string }` 中。
  - 在打开画布时，前端 Hook [`components/canvas/use-source-status.ts`](file:///Users/k/Documents/ZCode/Organize/apps/web/components/canvas/use-source-status.ts) 收集画布内所有 `sourceRef`，按需向 `reading_items` 和 `memos` 发起批量存活探测，返回 `"ok" | "missing" | "error"`。即便源模块数据被删或不可达，画布内依然能渲染快照卡片并温和提示「源内容已删除或不可用」。

---

### 1.4 当前数据存储、离线队列与备份恢复现状

`[已读代码确认]`
1. **云端存储（当前唯一完整事实源）**：
   - 所有业务实体均存储在 Supabase Postgres（001–094 共 94 个迁移文件）及 3 个 Supabase Storage Bucket（`images`、`attachments`、`import-files`）。
   - 实时协作笔记的 Yjs 文档增量作为二进制 `bytea` 存储在 `public.note_ydocs`（067），仅由 `apps/collab-server` 经 `service_role` RPC 读写。
2. **本地存储现状（仅作缓存、草稿与离线缓冲，尚无本地独立持久库）**：
   - **`localStorage`**：存储笔记编辑草稿（[`lib/notes/local-draft.ts`](file:///Users/k/Documents/ZCode/Organize/apps/web/lib/notes/local-draft.ts)）、速记草稿、打开的笔记标签页（`useOpenTabsStore`）、以及 **3 套离线重试队列**：
     - 笔记离线创建/删除队列（[`lib/offline/note-queue.ts`](file:///Users/k/Documents/ZCode/Organize/apps/web/lib/offline/note-queue.ts)）
     - 任务离线操作队列 v2 与死信队列（[`lib/offline/task-queue.ts`](file:///Users/k/Documents/ZCode/Organize/apps/web/lib/offline/task-queue.ts)，支持 `create`/`update`/`delete` 操作合并与 `sync_version` 冲突检测）
     - 速记离线创建队列（`lib/offline/memo-queue.ts`）
   - **`IndexedDB`**：**目前全项目仅有构思画布一处使用 IndexedDB**（[`lib/canvas/draft.ts`](file:///Users/k/Documents/ZCode/Organize/apps/web/lib/canvas/draft.ts)，数据库名 `organize-canvas`，含 `drafts` 与 `blobs` 两个 Object Store），用于缓存未同步到云端的画布文档和待上传图片二进制。
   - **Mock 内存数据库（[`lib/supabase/mock-data.ts`](file:///Users/k/Documents/ZCode/Organize/apps/web/lib/supabase/mock-data.ts)）**：仅在 `NEXT_PUBLIC_MOCK_BACKEND=true` 时生效，数据存在浏览器 JS 堆内存中，刷新页面即重置，不具备生产级本地持久化能力。
3. **备份与恢复合同（强耦合整库替换模型）**：
   - [`lib/backup/schema.ts`](file:///Users/k/Documents/ZCode/Organize/apps/web/lib/backup/schema.ts) 定义了 `BACKUP_VERSION = 9`，硬编码了 `BACKUP_TABLES` 共 **33 张表**。
   - 导出（[`lib/backup/export-data.ts`](file:///Users/k/Documents/ZCode/Organize/apps/web/lib/backup/export-data.ts)）并发拉取这 33 张表的用户数据打包为单个 JSON。
   - 恢复（[`lib/backup/restore.ts`](file:///Users/k/Documents/ZCode/Organize/apps/web/lib/backup/restore.ts) + [`091_import_ownership_backup.sql`](file:///Users/k/Documents/ZCode/Organize/supabase/migrations/091_import_ownership_backup.sql)）：
     - `inspectBackupV2()` 要求 33 张表数组必须齐全，且 `validateRelationships()` 严格检查跨表引用完整性（如 `tasks.note_id` 必须在 `data.notes` 中存在、`highlights.task_id` 必须在 `data.tasks` 中存在，否则直接报错拒绝恢复）。
     - `prepareRestorePayload()` 将 33 张表的所有主键/外键重新映射为全新 UUID，并重写笔记正文中的内部链接，最后调用 `restore_backup_v2_full` RPC。
     - **关键限制**：`restore_backup_v2_full` RPC 强制要求目标账号在全部 33 张业务表上**完全为空（空库整体替换）**，不支持按单个模块增量导入或合并恢复。


---

## 2. 可行性判断（核心深度评估）

### 2.1 三大维度总体结论与硬伤清单

1. **产品形态可行性：【可行】**
   - 将笔记、任务、日历、构思画布、稍后读、速记、文件、倒数日、经验、图谱等全部抽象为**「项目级平级功能模块（Project-Level Feature Modules）」**，笔记作为 `core / pre-installed` 默认已装模块，其余模块由用户在「模块中心 / 工作台」按需安装或卸载，完全契合当前 Next.js App Router 的路由分块结构。
   - **唯一产品认知前提**：必须区分**「实体模块（Entity Module，拥有独立数据表，如 Tasks、Notes、Canvas、Reading、Memos）」**与**「视图/透视模块（Lens/View Module，不设独立主表，消费其他模块实体，如 Calendar 消费 Tasks、Graph 消费 Notes+Tasks、Workbench 聚合各模块）」**。用户卸载 `Calendar` 只是卸载日历视图，不会清空 `Tasks`；而用户安装 `Calendar` 时，若尚未安装 `Tasks` 底层引擎，系统应自动挂载 `Tasks` 数据存储层（即便不显示待办列表 UI）。
2. **技术可行性：【有条件可行】**
   - 前端将 8 处硬编码入口（侧栏、热键、命令面板、QuickAdd、工作台、移动端、Tauri 托盘/刘海屏、回收站）收拢至统一的 `ModuleRegistry` 是标准架构重构，工作量中等（M）且风险可控。
   - **前提条件**：必须清理所有**「跨模块无条件预加载」**（首当其冲是 [`Sidebar`](file:///Users/k/Documents/ZCode/Organize/apps/web/components/layout/sidebar.tsx#L140) 顶层无条件调用 `useTaskRepository()` 和 [`ReminderPoller`](file:///Users/k/Documents/ZCode/Organize/apps/web/components/desktop/reminder-poller.tsx) 后台轮询），改为按「模块是否已安装 + 存储引擎类型」动态挂载 Provider 与后台任务。
3. **数据与权限可行性：【有条件可行（含 3 个必须在架构层绕开的硬伤）】**
   - **硬伤 A（跨表原子 RPC 断裂）**：当模块 A 在服务器、模块 B 在本地时，Postgres 内部的跨表事务 RPC（`save_note_with_tasks_v2`、`convert_highlight_reference`、`library_items`、`list_trash`）与外键触发器（`validate_highlight_reference`、`sync_note_links`）**100% 无法跨越「云端 Postgres ↔ 浏览器 IndexedDB / Tauri 本地文件」边界执行**。
   - **硬伤 B（实时协作与服务端守护进程失效）**：选择「仅本地存储」的模块，天然无法使用 `apps/collab-server`（Hocuspocus 强依赖云端 `note_ydocs` 与 `resource_role()` 鉴权 RPC）、无法使用公开网页分享（`/s/[token]` 服务端渲染读库）、也无法使用 GitHub Actions 触发的服务端 Web Push 提醒（`/api/cron/task-reminders`）。
   - **硬伤 C（备份 v9 整库强校验锁死）**：当前备份恢复要求 33 张表齐全且跨表外键严格闭合，一旦部分模块存本地、部分模块存云端，或者用户卸载了某模块，现有 `validateRelationships()` 会直接判定备份损坏。

---

### 2.2 专项评估 (a)：模块注册表/安装状态放哪？安装与卸载对各系统的影响

#### 1) 模块安装状态与存储策略应该放在哪里？
`[架构推演/结合现有表结构]` 需采用**「云端用户配置表 + 本地持久化镜像（双写握手）」**的混合存储方案，且区分「个人空间」与「团队协作空间（`workspaces`）」：

- **为什么不能只放服务器？**
  如果用户安装了某个「仅存本地（Local-only）」的隐私模块（例如私密日记或本地任务），或者用户在离线状态下启动 App，前端必须在首屏渲染前（甚至无网时）立刻知道哪些本地模块已启用、数据存在哪个 IndexedDB 表中。
- **为什么不能只放浏览器 `localStorage`？**
  用户在 Mac 桌面端（Tauri）和 Web 端登录同一个账号时，对「云端模块」的安装/卸载状态及导航栏布局偏好应当自动跨端同步。
- **推荐落地方案**：
  1. **云端表 `user_module_settings`（个人维度）**：记录 `(user_id, module_id, installed: boolean, storage_mode: 'server' | 'local', pinned_order: int, nav_slot: string, config: jsonb, updated_at)`。对于纯本地且不想让服务器知道的模块，允许仅写本地注册表；常规情况下同步安装清单，但明确标注每台设备上的 `local` 模块数据仅驻留本机。
  2. **团队空间表 `workspace_modules`（协作维度，挂接 063 迁移的 `workspaces` 表）**：在团队空间（[`/spaces`](file:///Users/k/Documents/ZCode/Organize/apps/web/app/(main)/spaces)）中，模块启用状态由空间 Owner/Admin 在 `workspace_modules` 中定义，且**团队空间内的共享模块强制 `storage_mode = 'server'`**（纯本地数据无法被其他协作者经 RLS 访问）。
  3. **客户端启动引导（Bootstrap Cache）**：在 `localStorage("organize:module-registry:<userId>")` 维护同步镜像，首屏零延迟读取，避免侧栏/顶栏因等待网络请求而闪烁（Layout Shift）。

#### 2) 安装与卸载对全链路运行时的影响矩阵

| 受影响子系统 | 代码现状（位置） | 模块【卸载 / 禁用】时的目标行为 | 实现机制设计 |
| :--- | :--- | :--- | :--- |
| **路由访问**<br>(Next.js App Router) | [`app/(main)/*`](file:///Users/k/Documents/ZCode/Organize/apps/web/app/(main)) 任何路径均可直接输入 URL 访问 | 导航入口隐藏；若用户通过旧书签/深链直接访问已卸载模块 URL（如 `/canvas/123`），**不报 404**，而是渲染统一的 `<ModuleNotInstalledGate moduleId="canvas" />` 温和拦截页，提供「一键启用该模块并打开」按钮 | 在各模块路由外层包一层轻量 `<ModuleRouteGuard moduleId="...">`（客户端比对 Registry 状态，零服务端开销） |
| **命令面板 (`⌘K`)** | [`command-palette.tsx`](file:///Users/k/Documents/ZCode/Organize/apps/web/components/command-palette.tsx) 硬编码 11 个跳转 + 6 表并发搜索 + 3 个新建动作 | 1. 隐藏已卸载模块的「跳转」「新建」指令；<br>2. **搜索时不再查询已卸载模块的表**；<br>3. 若用户输入已卸载模块关键词（如“日历”），在底部展示「可安装模块：日历（点击安装）」 | 将 `NAV_ITEMS`、`performSearch` 的 6 个查询分支、新建动作拆解到各模块的 `ModuleManifest.commands` 与 `ModuleManifest.searchProvider` 中，仅遍历 `installedModules` |
| **全局热键** | [`global-hotkeys.tsx`](file:///Users/k/Documents/ZCode/Organize/apps/web/components/layout/global-hotkeys.tsx) 硬编码 `GOTO_ROUTES` (`g c`, `g d` 等) | 已卸载模块的 `G + 键` 热键自动解绑（或按压时弹 Toast：「画布模块未启用，按 ⌘K 可安装」），释放快捷键空间 | 热键表改为从 `ModuleRegistry.getActiveHotkeys()` 动态生成 |
| **快速新建 (`⌘N` / FAB)** | [`quick-add.tsx`](file:///Users/k/Documents/ZCode/Organize/apps/web/components/quick-add.tsx) 硬编码 `memo`/`url`/`task`/`note` 四タブ | 仅展示已安装模块的捕捉 Tab；若 `Tasks` 卸载，自动关闭 `detectCapture` 向任务的智能分流 | 每个模块声明 `captureProvider?: CaptureAdapter`，`QuickAdd` 动态聚合已安装模块的捕捉器 |
| **后台查询 / 轮询 / 离线同步** | 1. [`sidebar.tsx`](file:///Users/k/Documents/ZCode/Organize/apps/web/components/layout/sidebar.tsx#L140) 顶层调 `useTaskRepository()`；<br>2. [`reminder-poller.tsx`](file:///Users/k/Documents/ZCode/Organize/apps/web/components/desktop/reminder-poller.tsx) 轮询 `/api/tasks/due-soon`；<br>3. 离线队列自动重放 | **彻底静默**：卸载 `tasks` 后，绝不发起 `tasks` 表 SELECT、`list_trashed_tasks` RPC、`/api/tasks/due-soon` 轮询，也暂停 `task-queue.ts` 离线队列冲刷 | 1. 从 `Sidebar` 移除 `useTaskRepository()`，改为任务模块内部或 badge 订阅按需加载；<br>2. `ReminderPoller` 与离线队列管理器监听 `isModuleInstalled('tasks')` |
| **工作台 (`/`) 与回收站 (`/trash`)** | [`today-view.tsx`](file:///Users/k/Documents/ZCode/Organize/apps/web/components/dashboard/today-view.tsx) 与 [`/api/trash`](file:///Users/k/Documents/ZCode/Organize/apps/web/app/api/trash/route.ts) 硬编码聚合所有模块 | 工作台只渲染已安装模块的 Widget；回收站默认只筛选已安装模块的资源类型（可提供“显示已卸载模块残留回收项”开关） | 工作台改为插槽化 `DashboardWidget[]`；回收站查询按已安装模块列表过滤 `resource_type` |
| **桌面壳 (Tauri) 与移动端** | [`main.rs`](file:///Users/k/Documents/ZCode/Organize/desktop/src-tauri/src/main.rs) 托盘、[`notch-panel.tsx`](file:///Users/k/Documents/ZCode/Organize/apps/web/components/desktop/notch/notch-panel.tsx)、[`mobile.ts`](file:///Users/k/Documents/ZCode/Organize/apps/web/lib/navigation/mobile.ts) | 刘海屏与移动端底栏/顶栏仅显示已安装模块；Tauri 托盘通过 IPC 同步已安装模块列表 | Web 端 Registry 变更时调 Tauri command 更新托盘菜单项；`NotchPanel` 读取同一个 `ModuleRegistry` |

---

### 2.3 专项评估 (b)：「单模块可选服务器或仅本地」与现有架构共存及跨存储联动（最大难点深剖）

这是 Kode 需求中技术复杂度最高的部分。我们分**「单模块内部机制共存」**与**「跨模块 A（云端）↔ B（本地）联动」**两层解剖：

#### 第一层：单模块选择「服务器 (`server`)」vs.「仅本地 (`local`)」时，现有 6 大底层机制如何共存？

```
                  ┌──────────────────────────────────────────────────┐
                  │         UI 组件与业务 Hook (React 层)            │
                  │  useNotes / useTaskRepository / useCanvasStore   │
                  └────────────────────────┬─────────────────────────┘
                                           │ 统一调用 ModuleStorageDriver<T> 接口
                         ┌─────────────────┴─────────────────┐
                         ▼                                   ▼
        ┌─────────────────────────────────┐ ┌─────────────────────────────────┐
        │   ServerStorageDriver (云端)    │ │   LocalStorageDriver (仅本地)   │
        ├─────────────────────────────────┤ ├─────────────────────────────────┤
        │ • Supabase Postgres 表 + RLS    │ │ • IndexedDB (Dexie/自定义) 或    │
        │ • CAS 乐观锁 (revision/version) │ │   Tauri SQLite / OPFS           │
        │ • Collab Server (Yjs note_ydocs)│ │ • 本地 CAS 版本号自增校验       │
        │ • Offline Queue (断网缓冲队列)  │ │ • BroadcastChannel 同机多标签同步│
        │ • 云端整库/分模块备份导出       │ │ • 本地自动快照导出 (FS/OPFS)    │
        └─────────────────────────────────┘ └─────────────────────────────────┘
```

1. **与现有 Supabase 表及 Repository 的共存**：
   - `[已读代码确认]` 目前 [`lib/tasks/repository.ts`](file:///Users/k/Documents/ZCode/Organize/apps/web/lib/tasks/repository.ts) 与 [`lib/canvas/repository.ts`](file:///Users/k/Documents/ZCode/Organize/apps/web/lib/canvas/repository.ts) 已经封装了较好的 Repository 层，但笔记（`notes`）、稍后读（`reading_items`）、倒数日（`countdown_days`）、经验（`lessons`）仍有大量组件直调 `createClient().from(...)` 或 `/api/*`。
   - **共存方案**：为每个可独立存储的模块定义统一的 `StorageAdapter` 接口（或者复用并升级现有的 [`lib/supabase/mock-client.ts`](file:///Users/k/Documents/ZCode/Organize/apps/web/lib/supabase/mock-client.ts) + [`lib/mock/api-shim.ts`](file:///Users/k/Documents/ZCode/Organize/apps/web/lib/mock/api-shim.ts) 路由分流机制！）。
   - **架构亮点发现**：Organize 代码库里其实已经有一套现成的客户端拦截器 [`lib/mock/api-shim.ts`](file:///Users/k/Documents/ZCode/Organize/apps/web/lib/mock/api-shim.ts) 和 [`lib/supabase/mock-client.ts`](file:///Users/k/Documents/ZCode/Organize/apps/web/lib/supabase/mock-client.ts)！目前它是全局开关（`NEXT_PUBLIC_MOCK_BACKEND=true`）且写内存 `mockDb`。只要将其改造为**「按表名 / API 路径前缀查 `ModuleRegistry.getStorageMode(moduleId)` 动态路由」**，并将存储后端从内存 `mockDb` 替换为 **IndexedDB（Web 端）+ Tauri 本地文件系统/SQLite（桌面端）**，就能在不重写所有 UI 组件的情况下实现「按模块切换云端与本地」！
2. **与 `revision` / CAS 乐观锁（`sync_version`）的共存**：
   - `[已读代码确认]` 笔记用 `revision`（031/065）、画布用 `revision`（`canvas_document_patch` 085）、任务用 `sync_version`（`update_task_atomic` 059）、同步块用 `revision`（073）。
   - **共存方案**：本地存储引擎（IndexedDB 单事务 `rw` 锁）在本地同样维护 `revision: number` / `sync_version: number` 自增字段。当同一个浏览器的两个标签页同时修改本地模块时，IndexedDB 事务内比对 `expected_revision`，不匹配同样返回 `conflict` 错误，完全复用前端现有的冲突弹窗与合并 UI！
3. **与角色权限 RPC（`resource_role` / `resource_acl`）的共存**：
   - `[已读代码确认]` 迁移 063–072 建立了基于 `workspaces`、`resource_acl`、`shares` 的服务端权限模型。
   - **共存边界（硬约束）**：凡是设为 `storage_mode = 'local'` 的模块，其所有实体固定隐式拥有 `role = 'owner'`，**在 UI 上直接置灰/隐藏「邀请协作者」「移交归属权」「生成公开分享链接（或提示需先将该条目迁移至云端才可生成公开链接）」**。这是最诚实、零歧义的产品边界。
4. **与实时协作（`note_ydocs` + `apps/collab-server`）的共存**：
   - `[已读代码确认]` `apps/collab-server` 通过 Supabase `service_role` 调 `get_note_ydoc_state` / `save_note_ydoc_state` RPC（067）。
   - **共存边界**：当笔记模块设为 `local`（或单篇笔记标记为本地存储）时，编辑器自动走现有的「非协作降级路径」（即 `NEXT_PUBLIC_COLLAB_WS_URL` 未配置时的乐观锁 + 本地草稿主链，代码里已经原生支持这种降级！），并通过浏览器的 `BroadcastChannel` 或 `y-indexeddb` 实现本机多窗口同步。
5. **与离线队列（`lib/offline/*`）的共存**：
   - 当模块设为 `server` 时，沿用现有的 `note-queue.ts` / `task-queue.ts` / `memo-queue.ts` 断网缓冲队列；
   - 当模块设为 `local` 时，写入本地 IndexedDB 即为最终落盘（延迟 < 5ms），**直接旁路（Bypass）离线同步队列**，不再向服务器发起任何同步冲刷。
6. **与备份恢复合同（`lib/backup/*`）的共存**：
   - **必须升级备份合同（从 v9 演进为 v10 模块化信封格式）**：
     - 将备份结构改为 `ModularBackupEnvelope`：`{ version: 10, exportedAt, modules: { [moduleId]: { storageMode: 'server' | 'local', schemaVersion: number, tables: { ... } } } }`。
     - **本地自动备份机制**：对于设为 `local` 的模块，在 Web 端利用 **File System Access API**（用户授权一个本地备份文件夹）或 **OPFS（Origin Private File System）+ 手动导出 `.organize-backup.json`**；在 Tauri 桌面端（[`desktop/src-tauri`](file:///Users/k/Documents/ZCode/Organize/desktop/src-tauri)）直接定时写入用户本地目录 `~/Documents/Organize/Backups/<module>-YYYYMMDD.json`（保留最近 N 份滚动快照）。
     - **解除外键硬阻断**：修改 [`lib/backup/restore.ts`](file:///Users/k/Documents/ZCode/Organize/apps/web/lib/backup/restore.ts) 的 `validateRelationships()`——当跨模块外键指向的目标模块未包含在当前备份包中（因为目标模块在另一端或已卸载）时，**不报错阻断恢复，而是将外键置为 `NULL` 或保留在软引用 `entity_refs` 表中（悬空引用容忍）**。

---

#### 第二层：当「模块 A 在服务器、模块 B 在本地」时，跨模块数据共享与联动怎么处理？（核心攻坚）

假设典型混合场景：**用户的「笔记 (`Notes`)」保存在服务器（方便多端阅读和分享），但「任务 (`Tasks`)」和「速记 (`Memos`)」设置为仅保存在本机（隐私或极速本地管理），同时安装了「日历 (`Calendar`)」和「构思画布 (`Canvas`，保存在服务器)」**。

此时如果沿用现有代码，会发生 **4 处崩溃**，必须按以下架构逐一解耦重构：

##### 崩溃点 1：笔记内嵌任务双向同步（`save_note_with_tasks_v2` RPC）
- **现状为什么会崩**：笔记在云端，保存时调云端 Postgres 的 `save_note_with_tasks_v2(p_note_id, p_content, p_task_bindings, ...)`。云端 PG 试图在 `public.tasks` 表里 `SELECT ... FOR UPDATE` 并更新任务状态，但用户的任务在本地 IndexedDB 里！云端 `public.tasks` 根本查不到该 `task_id`，RPC 直接抛 `RAISE EXCEPTION 'task_not_found'`，导致**连云端笔记都保存失败**！
- **解耦重构方案：「存储无关的两阶段协调器（Client-Side Saga Coordinator）」**
  1. **将「笔记保存」与「任务同步」在数据库层解耦**：云端笔记保存只管更新 `public.notes` 和 `public.note_links`（不再在 PG 函数内锁 `public.tasks` 表）。
  2. **提取客户端协调器 `NoteTaskSyncCoordinator`**：
     - 笔记正文 JSONB 内的 `taskItem` 节点保存统一格式的软引用属性：`attrs: { id: taskItemId, linkedTaskRef: "organize://tasks/<taskId>", snapshotTitle: "...", snapshotChecked: false }`。
     - 当用户在笔记编辑器勾选或修改任务行时，保存管线分两步走：
       - **Step A**：调用 `NotesStorageDriver.saveNote(...)`（无论笔记在云还是在本地）。
       - **Step B**：从笔记 JSONB diff 出变更的 `taskBindings`，调用 `TasksStorageDriver.syncBoundTasks(bindings)`（如果 `Tasks` 在云端，调云端 `tasks` 批量更新 RPC；如果 `Tasks` 在本地，直接更新本地 IndexedDB 的 `tasks` 表！）。
     - **跨端查看降级**：如果用户在另一台手机上打开这篇云端笔记，而那台手机没有本机的本地任务库，`useEntityResolver("organize://tasks/<taskId>")` 探测到本地找不到该任务，UI 直接使用笔记 JSONB 里内嵌的 `snapshotTitle` 和 `snapshotChecked` 渲染只读/快照状态，并显示小图标「⚡ 该任务存储在另一台设备的本地库中」。

##### 崩溃点 2：构思画布（云端）引用速记/稍后读（本地），或反过来
- **现状为什么能半工作**：`[已读代码确认]` 画布的 [`lib/canvas/source-ref.ts`](file:///Users/k/Documents/ZCode/Organize/apps/web/lib/canvas/source-ref.ts) 已经采用了「无数据库外键 + JSON 内嵌快照（`title`, `excerpt`, `url`）」设计！
- **需要补齐的一步**：目前 [`components/canvas/use-source-status.ts`](file:///Users/k/Documents/ZCode/Organize/apps/web/components/canvas/use-source-status.ts#L50-L79) 写死了 `supabase.from("reading_items")` 和 `supabase.from("memos")`。只需将其改为调用 `EntityResolver.checkStatus(sourceRefs)`——它会根据 `reading` 和 `memos` 模块当前配置的 `storageMode`，自动去查云端 Supabase 或本地 IndexedDB。在本机打开云端画布时，依然能与本地速记实时联动；在其他设备打开云端画布时，自动降级显示 `sourceRef` 里的快照摘要！

##### 崩溃点 3：聚合型模块（日历 `Calendar`、工作台 `Workbench`、图谱 `Graph`、命令面板搜索 `⌘K`、回收站 `Trash`）
- **现状为什么会崩**：[`089_library_unified_query.sql`](file:///Users/k/Documents/ZCode/Organize/supabase/migrations/089_library_unified_query.sql)（`library_items` RPC）和 [`086_canvas_trash.sql`](file:///Users/k/Documents/ZCode/Organize/supabase/migrations/086_canvas_trash.sql)（`list_trash` RPC）在服务端 PG 内做 `UNION ALL`。如果 `reading_items` 在云端、`memos` 在本地，云端 RPC 查不到本地速记。
- **解耦重构方案：「客户端联邦查询合并器（Federated Query Merger）」**
  - **日历 (`Calendar`) ↔ 任务 (`Tasks`)**：由于日历是 `Tasks` 的纯视图模块，它本身不设独立存储位置，而是**自动继承 `Tasks` 模块的 `storageMode`**（通过同一个 `useTaskRepository` 读取）。只要 `Tasks` 在本地，日历就 100% 读本地；若未来日历还要叠加显示「倒数日 (`Countdown`)」或「每日笔记 (`Notes`)」，则在前端日历 Selector 层将 `TasksDriver.listByDateRange(start, end)` 与 `CountdownDriver.listAll()` 在内存中按日期归并（个人知识库单月日程通常 < 500 条，客户端内存归并耗时 < 1ms）。
  - **资料库统一视图 / 回收站 / 全局搜索**：废弃「在单次 PG RPC 里跨模块硬 `UNION ALL`」的做法，改为前端 `FederatedQuery` 并发调用各已安装模块的 `StorageDriver.query(filter)`（云端模块调 Supabase，本地模块查 IndexedDB），在客户端做排序与游标合并。

##### 崩溃点 4：数据库硬外键列（`tasks.note_id`, `lessons.task_id`, `highlights.task_id`, `memo_notes`）
- **现状为什么会崩**：如果 `highlights` 在云端，`tasks` 在本地，用户在稍后读高亮上点「转为任务」，云端 `highlights.task_id` 有外键 `REFERENCES public.tasks(id)` 和触发器 `validate_highlight_reference()`（042），把本地生成的任务 UUID 写进云端 `highlights.task_id` 会触发 **Postgres 外键违例（Foreign Key Violation 23503）**！
- **解耦重构方案**：
  - 所有跨模块的关联列，在云端数据库要么**移除跨模块硬外键约束（DROP CONSTRAINT，改为逻辑 UUID + 应用层/软引用表 `entity_links`）**，要么统一收口到一张**无外键强约束的通用跨模块关系表 `entity_links`**（见 2.4 节）。

---

### 2.4 专项评估 (c)：模块间共享数据的统一机制与卸载后处理

要让任意两个平级模块既能独立安装/切换存储，又能深度联动，必须在底座建立 **4 项标准协议**：

```mermaid
flowchart TB
    subgraph Modules["平级功能模块 (按需安装, 独立选择 Server / Local)"]
        M_Notes["笔记模块 (Notes)"]
        M_Tasks["任务模块 (Tasks)"]
        M_Cal["日历视图 (Calendar)"]
        M_Canvas["构思画布 (Canvas)"]
        M_Lib["稍后读/速记 (Library/Memos)"]
    end

    subgraph Kernel["模块化底座核心协议 (Micro-Kernel)"]
        ER["1. 统一实体寻址与快照协议 (EntityRef + Snapshot)"]
        EB["2. 强类型应用事件总线 (Typed Domain Event Bus)"]
        QC["3. 联邦能力契约注册表 (Capability Providers)"]
        EL["4. 双向软链接索引库 (EntityLink Index: 云+本地)"]
    end

    M_Notes <--> Kernel
    M_Tasks <--> Kernel
    M_Cal <--> Kernel
    M_Canvas <--> Kernel
    M_Lib <--> Kernel
```

#### 1) 统一实体模型与寻址协议（`EntityRef` + `EntityEnvelope`）
推广构思画布 [`source-ref.ts`](file:///Users/k/Documents/ZCode/Organize/apps/web/lib/canvas/source-ref.ts) 的成功经验，定义全项目通用的跨模块实体引用标准：

```ts
export type ModuleId =
  | "notes" | "tasks" | "calendar" | "countdown" | "lessons"
  | "canvas" | "reading" | "memos" | "files" | "collections" | "graph";

export interface EntityRef {
  /** 统一 URI，例如 organize://tasks/550e8400... */
  uri: string;
  moduleId: ModuleId;
  entityType: "note" | "task" | "memo" | "reading_item" | "highlight" | "canvas" | "lesson" | "countdown";
  entityId: string;
  /** 写入引用时的轻量快照（当目标模块被卸载、或目标存储在另一台设备本地不可达时，用于优雅降级展示） */
  snapshot: {
    title: string;
    subtitle?: string;      // 如截止日期、URL 域名、状态摘要
    status?: string;        // 如 "todo" | "done" | "unread"
    updatedAt: string;
  };
}
```

#### 2) 跨模块查询接口与能力契约（Capability Contracts）
模块间**禁止直接 `import` 对方的私有表或内部组件**，而是通过内核注册的 4 类标准能力契约通信：
1. **`EntityResolutionContract`（实体解析与状态订阅）**：
   - `resolveEntities(refs: EntityRef[]): Promise<Map<string, ResolvedEntityState>>`
   - 任何模块（如笔记中的任务行、画布中的速记卡片、任务详情中的关联笔记）调用此接口批量获取目标实体的最新标题、完成状态、存活状态（`alive | trashed | missing | module_uninstalled | local_other_device`）。
2. **`SchedulableContract`（可排期日历源契约）**：
   - `queryScheduledItems(range: { start: Date; end: Date }): Promise<CalendarFeedItem[]>`
   - `Tasks`、`Countdown`、甚至未来的「含日期属性的数据库行 (`Databases`)」只要实现此契约，安装了 `Calendar` 模块后就会自动出现在日历上，并支持在日历中拖拽回调 `rescheduleItem(ref, newSlot)`！
3. **`SearchableContract` & `CapturableContract`（全局搜索与快速捕捉契约）**：
   - 供 `CommandPalette` (`⌘K`) 与 `QuickAdd` (`⌘N`) 动态聚合。
4. **`LinkIndexContract`（双向反链索引契约）**：
   - 将现有的 `note_links`（078 仅限笔记→笔记/稍后读）泛化为通用边表 `entity_links(source_uri, target_uri, link_type, snapshot_json)`，在云端和本地 IndexedDB 各有一份，任何模块详情页只需调用 `useBacklinks(currentEntityUri)` 即可渲染「被哪些笔记、画布、任务、经验引用了」。

#### 3) 强类型跨模块事件总线（升级 `lib/plugin/bootstrap.ts`）
`[已读代码确认]` 目前项目里散落着大量无类型的 `window.dispatchEvent(new CustomEvent("organize:new-task"))`、`reading:item-created`、`organize:memo-created` 等 DOM 事件。
- 将其收拢升级为内核级 `DomainEventBus`：
  - `entity.created` / `entity.updated` / `entity.trashed` / `entity.restored`
  - 当 `Tasks` 模块完成一个任务时，广播 `entity.updated({ uri: "organize://tasks/123", patch: { status: "done" } })`；当前打开的 `Notes` 编辑器或 `Canvas` 画布监听到该 URI 后，无需刷新页面即可实时更新内嵌任务勾选框与横幅状态。

#### 4) 权限边界控制
- 当模块 A（云端共享笔记，协作者可见）引用了模块 B（用户私密云端任务或本机本地任务）时：
  - **写入时最小快照脱敏**：如果宿主文档处于共享/公开状态（`shares` 或 `workspace_id IS NOT NULL`），插入跨模块引用时提示用户是否写入标题快照，或仅写入受保护引用。
  - **读取时二次鉴权**：协作者打开共享笔记时，`EntityResolutionContract` 调用服务端查询任务会受 RLS 拦截返回 `forbidden / inaccessible`，前端展示「🔒 私密关联项（无权查看详情）」，绝不越权泄露模块 B 的正文。

#### 5) 卸载模块后，数据与跨模块引用如何处理？
必须给用户提供清晰、安全、可逆的 **三级卸载语义**：
1. **默认：「仅停用功能模块（保留数据）」**：
   - 从导航栏、命令面板、热键、工作台中卸载该模块入口，停止该模块的一切后台拉取与轮询。
   - **底层数据（无论是云端表还是本地 IndexedDB）原封不动保留**。
   - 其他已安装模块中指向该模块的数据引用（如笔记里引用的任务、画布里引用的速记）：`resolveEntities` 返回状态 `module_uninstalled`，UI 渲染为**带快照的静态只读胶囊**（点击时弹出气泡：「该内容属于已停用的『待办任务』模块，是否重新启用以查看详情？」）。
2. **可选：「卸载并归档导出数据」**：
   - 一键将该模块的数据导出为独立的 `.organize-module-backup.json` 文件保存到本地，然后清空该模块数据。
3. **显式高危操作：「卸载并彻底清空该模块数据」**：
   - 需二次输入模块名称确认。清空后，其他模块中指向它的 `EntityRef` 自动回退为纯快照文本（类似 Notion 中源页面删除后的 Broken Link / Snapshot 卡片），**绝不会因为外键级联删除而把宿主笔记或画布内容搞坏**。

---

### 2.5 专项评估 (d)：是否支持「第三方模块」？（官方模块 vs. 第三方沙箱代价）

`[已读代码确认 + 架构判断]`
- **结论：第一、二阶段强烈建议「仅支持官方/第一方编译期内置模块（First-Party Bundled Modules）」；现阶段做「运行期动态加载第三方模块」性价比极低且安全风险极高。**
- **为什么官方模块（Bundled + Lazy Loaded）是最佳甜点？**
  - 利用 Next.js / Webpack 的 `next/dynamic` 和路由级 Code Splitting，官方模块源码虽在同一个 Monorepo（可拆分为 `packages/modules/*` 或 `apps/web/modules/*`），但未安装的模块其 JS Bundle 不会被客户端下载执行，完美兼顾了 TypeScript 全链路类型安全、共享 Radix UI / Tailwind Design Tokens（[`docs/design/tokens.json`](file:///Users/k/Documents/ZCode/Organize/docs/design/tokens.json)）、以及零沙箱损耗。
- **如果未来开放「第三方模块」需要付出什么代价？**
  1. **代码执行沙箱（XSS 与凭证窃取风险）**：`[已读代码确认]` 当前 `lib/plugin/loader.tsx` 直接在主线程同源上下文运行插件代码。如果运行不受信任的第三方 JS，它可以直接读取同源下的 Supabase Auth Cookie/Token、`localStorage` 中的离线数据与 IndexedDB 本地库。要做真正的第三方模块，必须像 Figma / VS Code Web 那样引入 **`iframe` 沙箱 + `postMessage` RPC 桥** 或 **ShadowRealm / Web Worker + 声明式 UI JSON**。
  2. **数据库 Schema 隔离**：第三方模块不能直接建 Postgres 表或改 RLS，必须为其提供通用的键值/文档扩展表 `module_custom_entities(user_id, module_id, collection, entity_id, data_jsonb, indexed_tags)`。
  3. **定位建议**：保留现有的 [`packages/plugin-sdk`](file:///Users/k/Documents/ZCode/Organize/packages/plugin-sdk/src/index.ts) 用于轻量扩展（如自定义 AI Action、内容抓取清洗器），而项目级平级功能模块（日历、看板、习惯打卡、番茄钟、财务账本等）走**第一方官方模块商店**模式。

---

### 2.6 专项评估 (e)：对现有用户与旧链接、旧数据的迁移成本

`[架构推演/兼容性保证]` 如果设计得当，现有用户的迁移成本可以做到**接近零感知（Zero-Downtime & Zero-Data-Loss）**：

1. **老用户默认安装态迁移**：
   - 对于迁移上线前已注册的存量用户（或数据库里除 `notes` 外已有 `tasks` / `reading_items` / `canvas_documents` 数据的用户），初始化脚本自动将其已产生数据的模块标记为 `installed = true, storage_mode = 'server'`；
   - 对于全新注册用户（Onboarding），可以只默认安装 `notes`（笔记），或者在 [`components/onboarding.tsx`](file:///Users/k/Documents/ZCode/Organize/apps/web/components/onboarding.tsx) 引导页让用户勾选想要启用的模块与存储位置。
2. **旧 URL 深链兼容**：
   - 保持现有路由路径（`/notes`, `/tasks`, `/tasks/calendar`, `/canvas`, `/library`）不变！
   - 即使未来日历从「待办子 Tab」提升为独立平级模块（`/calendar`），只需在 `/tasks/calendar` 保留一行 `redirect('/calendar')`（就像代码库里现有的 `/inbox` → `/library`、`/memos` → `/library?view=memos`、`/lessons` → `/tasks/lessons` 一样），所有旧书签、笔记内链、Tauri 深链 100% 不断链。
3. **云端存量数据切换到「仅本地」的平滑迁移向导**：
   - 当用户把一个已有云端数据的模块（如 `Tasks`）从 `server` 切换为 `local` 时，弹出「存储位置迁移向导」：
     1. 自动从 Supabase 拉取该模块全量数据写入本机 IndexedDB / 本地库；
     2. 校验本地写入条数与校验和（Checksum）无误；
     3. 询问用户：「本地数据已就绪，是否同时清理服务器上的副本？（或保留服务器只读归档）」。
   - 反之，从 `local` 切回 `server` 时，批量 Upsert 本地数据到 Supabase。


---

## 3. 备选架构方案对比（从保守到激进的 3 个档位）

为帮助 Kode 在「研发投入」「架构纯粹性」与「上线速度」之间做权衡，以下设计了从保守到激进的 **3 套完整架构方案**：

### 方案一（保守档 / 规模 S–M）：「壳层模块装配器 + 客户端双模分流 Shim（Shell Assembler + Storage Shim）」

- **核心思路**：不改动现有的 94 个数据库迁移、不拆解现有的 Postgres RPC，而是在前端建立统一的 `ModuleRegistry` 接管 8 大 UI 入口（侧栏/新导航、命令面板、热键、QuickAdd、工作台、移动端、Tauri），并直接升级现有的 [`lib/supabase/mock-client.ts`](file:///Users/k/Documents/ZCode/Organize/apps/web/lib/supabase/mock-client.ts) + [`lib/mock/api-shim.ts`](file:///Users/k/Documents/ZCode/Organize/apps/web/lib/mock/api-shim.ts) 为**「按模块表名分流的 IndexedDB 本地存储拦截器」**。
- **用户看到什么**：
  - 打开「模块中心（原 `/plugins` 升级）」，看到笔记（默认已装）、待办任务、日历、构思画布、稍后读、速记、经验、倒数日、知识图谱等平级模块卡片。
  - 点击「安装 / 卸载」立即生效（无需整页刷新）；安装时可选择「☁️ 云端同步」或「💻 仅存本机（支持本地自动备份）」。
- **数据与联动机制**：
  - 同属云端的模块继续走现有 Supabase 表与 RPC，联动 100% 保持现状；
  - 同属本地的模块走浏览器 IndexedDB（`OrganizeLocalDB`），并在客户端拦截器内复刻 `save_note_with_tasks` 等核心逻辑；
  - **受限点**：若模块 A 在云端、模块 B 在本地，跨存储联动自动降级为「仅保留单向 URL / 快照跳转，禁用跨存储强事务绑定（如云端笔记内不能直接双向勾选同步本地任务）」。
- **优点**：改动面最小、2–3 周即可交付体验完整的「模块化安装 + 新导航形态 + 纯本地模块模式」，零数据库破坏风险。
- **缺点/风险**：「云端模块 ↔ 本地模块」混搭时的深度双向联动受限；`api-shim` 拦截层长期维护需要注意与服务端 API 对齐。

---

### 方案二（平衡推荐档 / 规模 M–L）：「微内核模块注册表 + 统一 `EntityRef` 软引用契约 + 双模 Repository 驱动层（Modular Kernel & Federated Entity Architecture）」

- **核心思路**：将每个平级功能正式定义为标准 `OrganizeModule` 清单（声明路由、指令、热键、捕捉器、日历源、搜索源、存储表及 Repository 驱动），并将全项目的跨模块硬耦合（特别是 `Notes ↔ Tasks`、`Highlights ↔ Tasks/Notes`、`Canvas ↔ Reading/Memos`）统一重构为 **「`EntityRef` 软引用 + 快照 + 客户端两阶段协调器（Client Saga）+ 联邦查询合并器」**。
- **用户看到什么**：
  - 笔记只是默认出厂预装的第 1 个模块；用户可以自由组装自己的工作台（例如只装「笔记 + 画布」，或「笔记 + 任务 + 日历」）。
  - 任意实体模块均可随时在「服务器存储」与「仅本地存储」之间切换（带数据双向迁移向导与本地自动滚动备份）。
  - **真正的跨存储无感联动**：即便「笔记在云端、任务在本地、日历也在本地」，用户在云端笔记里写任务行依然能自动同步到本地任务表并出现在本地日历上；换到另一台没装本地任务的设备上打开该云端笔记时，自动平滑降级显示任务快照！
- **数据与联动机制**：
  - 每个模块通过 `ModuleStorageDriver<T>`（`SupabaseDriver` vs `IndexedDBDriver` / `TauriSQLiteDriver`）读写数据；
  - 跨模块不再依赖 PG 外键与跨表锁，全部走 `EntityResolutionContract`、`SchedulableContract`、`DomainEventBus` 和 `entity_links` 双向软索引表；
  - 备份系统升级为 v10 `ModularBackupEnvelope`，支持按单模块导入导出及本地目录定时自动备份。
- **优点**：真正兑现 Kode 提出的全部 5 项核心诉求，彻底解开云端与本地混合存储的死结，同时保持第一方 TypeScript 编译期类型安全。
- **缺点/风险**：需要改造笔记保存管线（拆分 `save_note_with_tasks_v2` 强耦合）并补齐各模块的 `Repository` 抽象，工程量属于中型偏大（M–L，约 4–6 周分步交付）。

---

### 方案三（激进档 / 规模 XL）：「本地优先 PGlite/SQLite 嵌入式同构数据库 + 完全沙箱化模块平台（Local-First Isomorphic Engine）」

- **核心思路**：在浏览器端（WebAssembly PGlite 或 SQLite WASM + OPFS）与 Tauri 桌面端（原生 SQLite / Embedded Postgres）直接运行完整的本地关系型数据库，让**所有模块在本地都拥有与服务端同构的 SQL 表、触发器与查询能力**；选择「存服务器」的模块实际上是通过同步引擎（类似 ElectricSQL / PowerSync / 自定义 CRDT Sync）将本地表增量同步到 Supabase；同时通过 `iframe` / Worker 沙箱开放第三方开发者编写外部模块。
- **用户看到什么**：
  - 极致丝滑的 0ms 本地读写体验；
  - 「存本地」与「存服务器」对模块代码完全透明——「仅本地」只是关闭了该模块表的云端同步开关！因此本地模块与云端模块在同一台设备上的同一个本地 SQL 引擎内可以直接 `JOIN` 和跑事务！
  - 拥有开放的第三方模块市场（可从外部 URL 安装社区模块）。
- **优点**：从根源上消灭了「云端 SQL vs. 本地 NoSQL」的异构分裂，本机跨模块 SQL `JOIN` 零阻抗。
- **缺点/风险（极高）**：
  - 浏览器端 PGlite WASM 首包体积增加 3MB–8MB，移动端内存开销大；
  - 现有 94 个依赖 Supabase `auth.uid()` 和 RLS 的迁移脚本需要大量适配才能在本地 PGlite 跑通；
  - 相当于重写整个数据底座，工期长达 3–4 个月以上，且期间极易阻塞正常业务迭代。

---

### 三套备选方案全景对比表

| 维度 | 方案一：保守档（壳层开关 + Shim 分流） | 方案二：平衡推荐档（微内核 + EntityRef + 双模驱动） | 方案三：激进档（PGlite 本地优先 + 开放沙箱） |
| :--- | :---: | :---: | :---: |
| **规模与工期估算** | **S–M**（约 2–3 周） | **M–L**（分 3 期，共 4–6 周） | **XL**（3–4 个月以上） |
| **平级安装/卸载与去左侧栏** | ✅ 完整支持 | ✅ 完整支持 | ✅ 完整支持 |
| **单模块可选服务器 / 仅本地** | ⚠️ 支持（基于 `api-shim` + IndexedDB） | ✅ 原生支持（标准 `StorageDriver` + 迁移向导） | ✅ 原生支持（同构库表级同步开关） |
| **A 在云端 + B 在本地时的深度联动** | ❌ 仅限快照/跳转，不支持跨存储双向事务 | ✅ **完整支持**（Client Saga + 联邦查询 + 快照降级） | ✅ 本机同库直接联动，跨设备靠快照 |
| **对现有 94 个数据库迁移的冲击** | 零修改 | 仅新增 `user_module_settings` / `entity_links`，平滑演进 | 需大规模重构迁移以兼容本地嵌入式 SQL |
| **可回退性（Reversibility）** | 极高（随时可一键恢复全开状态） | 高（分步特性开关推进） | 低（底层存储引擎不可逆替换） |

---

## 4. 「不放左侧列表」的替代导航与工作区形态（5 种设计方案）

既然功能变成了按需安装的平级模块（有的人只装 2 个模块，有的人装了 10 个模块），传统的「左侧固定挂一长串菜单」确实不再合适——装少了左侧空旷浪费空间，装多了左侧沦为拥挤的杂货铺。

结合代码库现有的 [`NoteTabsBar`](file:///Users/k/Documents/ZCode/Organize/apps/web/components/notes/note-tabs-bar.tsx)、[`CommandPalette`](file:///Users/k/Documents/ZCode/Organize/apps/web/components/command-palette.tsx) 和中性灰 Codex 极简设计语言（[`DESIGN.md`](file:///Users/k/Documents/ZCode/Organize/DESIGN.md)），以下提供 **5 种「去左侧固定列表」的替代交互形态**：

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ 形态 A：通用多模块工作区标签栏 (Universal Tabs + '+' 模块启动器)             │
│ [🏠] [📝 项目周报 ×] [✅ 今日待办 ×] [📅 10月日历 ×] [🎨 架构画布 ×] [ + ]   │
├──────────────────────────────────────────────────────────────────────────────┤
│ 形态 B：顶栏自适应胶囊切换器 + ⌘K 驱动 (Top Pill Bar + Launcher)             │
│ Organize    ( 📝 笔记 | ✅ 任务 | 📅 日历 | 🎨 画布 | ⊞ 全部模块 )     🔍 ⌘K │
├──────────────────────────────────────────────────────────────────────────────┤
│ 形态 C：极简可收起窄轨 Dock + 双栏分屏拼图 (Micro Dock + Split View)         │
│ [📝] │ 左侧：正在写的笔记             │ 右侧分屏：日历 / 待办 / 构思画布     │
│ [✅] │ (点击任务行直接与右侧日历联动) │ (任意两个已安装模块可并排同屏联动！) │
│ [📅] │                                │                                      │
│ [⊞]  │                                │                                      │
└──────────────────────────────────────────────────────────────────────────────┘
```

### 形态 1：浏览器级「通用多模块工作区标签栏 + `+` 模块启动器（Universal Workspace Tabs）」★ 极力推荐
- **灵感与代码基础**：目前 Organize 已经有非常成熟的 [`NoteTabsBar`](file:///Users/k/Documents/ZCode/Organize/apps/web/components/notes/note-tabs-bar.tsx)（基于 `useOpenTabsStore`），但被人为限制在 `pathname.startsWith("/notes/")` 才显示。
- **桌面端交互**：
  - **彻底取消左侧一级导航栏**（或将其变为仅在编辑笔记需要看目录树时按 `⌘\` 呼出的局部抽屉）。
  - 屏幕最上方就是一条类似 Chrome / Figma / Obsidian 的**全模块通用标签栏（Universal Tabs Bar）**。
  - 标签页不再只能是某篇笔记——**一个标签页可以是一篇笔记、一个待办视图、一个日历、一张构思画布、或稍后读列表**！
  - 点击标签栏右侧的 **`[ + ]` 新建标签页按钮**（或按 `⌘T`），展现一个清爽的**「已安装模块九宫格启动器（New Tab Module Launcher）」**，用户点击哪个模块就在新标签页打开，还可以将常用模块「固定为左侧常驻图标 Tab（Pinned Tab）」。
- **移动端做法**：底部只有一个 `[ 🏠 启动台 ]` + `[ 🗂️ 已打开标签页切换器（类似手机 Safari 标签视图） ]` + `[ ➕ 快速捕捉 ]`。
- **利弊**：
  - **利**：把整个屏幕 100% 宽度还给内容创作；装 2 个模块和装 12 个模块在视觉上一样干净；天然契合多模块高频切换。
  - **弊**：深度依赖文件夹树的用户需要习惯在「笔记模块标签页内部」展开二级目录抽屉。

### 形态 2：顶栏胶囊导航 + `⌘K` 模块启动台（Top Segmented Pill + Spotlight Launcher）
- **桌面端交互**：
  - 移除左侧边栏，在页面顶部居中使用一枚精致的毛玻璃胶囊条（Segmented Pill），仅展示用户设为「置顶（Pinned）」的 3–5 个核心模块（如 `笔记 | 任务 | 日历 | 画布`）。
  - 胶囊最右侧是一个 **`⊞ 模块库 (⌘K)`** 按钮，点击弹出类似 macOS Launchpad / Raycast 的浮层面板，展示所有已安装模块、未安装模块商店以及全局搜索。
- **移动端做法**：顶部状态栏下方或底部悬浮胶囊（Floating Bottom Pill，类似 iOS 18 相册 / Apple Music 悬浮底栏），左右滑动即可在已安装模块间切换。
- **利弊**：
  - **利**：极其符合当前 [`DESIGN.md`](file:///Users/k/Documents/ZCode/Organize/DESIGN.md) 的现代克制美学，视觉重心居中，学习成本为零。
  - **弊**：置顶超过 5 个模块时顶栏胶囊会变宽，超出部分需折叠进 `⊞ 更多`。

### 形态 3：Apple / Craft 式「模块化主页工作台墙（Bento Home Wall）」
- **桌面端交互**：
  - 应用没有常驻侧栏。进入 `/` 首页即是一面**可自由拖拽大小的 Bento 模块磁贴墙（升级现有的 [`DashboardHub`](file:///Users/k/Documents/ZCode/Organize/apps/web/components/dashboard/dashboard-hub.tsx)）**。
  - 每个已安装的模块在主页上都是一个**活的交互式微件磁贴（Live Widget Tile）**：例如「日历磁贴」直接显示本周日程、「待办磁贴」可直接勾选任务、「速记磁贴」可直接输入、「画布磁贴」显示最近画布缩略图。
  - 点击任意磁贴右上角的「展开全屏」进入该模块沉浸视图；沉浸视图左上角只有一个 `← 返回工作台 (Esc)` 和模块快速切换下拉菜单。
- **移动端做法**：天然就是一套完美的手机桌面 Widget 信息流，单手上下滚动即可总览并操作所有已安装模块，点击进入子页面，右滑返回。
- **利弊**：
  - **利**：「安装一个模块 = 工作台上多一块活磁贴」，用户对「安装/卸载」和「跨模块数据共享」的体感最强！
  - **弊**：从模块 A 直接切到模块 B 若每次都回主页会多一次点击（需配合 `⌘K` 或顶栏面包屑下拉菜单弥补）。

### 形态 4：Obsidian / VS Code 式「可拖拽分屏拼图 + 极窄图标轨（Split Panes + Micro Rail）」
- **桌面端交互**：
  - 左侧仅保留一条 `44px` 宽的极窄图标轨（Icon Rail，只显示用户固定的模块图标，无文字），甚至可自动隐藏（鼠标贴左边缘唤出）。
  - **核心杀手锏——多模块同屏并排（Split Workspace）**：允许用户把「笔记」放左半屏，「日历」或「任务」或「构思画布」拖到右半屏同屏打开！
  - 当左屏写笔记、右屏开日历时，在左屏笔记里写下一条带日期的任务，右屏日历**实时跳出该日程**；或者左屏看稍后读文章、右屏开构思画布，直接把左屏高亮拖进右屏画布！
- **移动端做法**：手机屏幕不支持左右分屏，自动退化为底部 4 图标栏 + 抽屉面板（Bottom Sheet 半屏预览联动模块）。
- **利弊**：
  - **利**：能把「模块间实时数据联动」的价值发挥到极致（眼见为实的同屏联动）！
  - **弊**：需要对现有依赖全屏 URL 路由（`usePathname`）的页面做容器化封装（让一个页面组件既能作为独立路由渲染，也能作为 `<ModulePane moduleId="calendar" />` 在分屏容器内渲染）。

### 形态 5：Arc 浏览器 Spaces 式「按场景/项目组装模块集（Contextual Spaces）」
- **桌面端交互**：
  - 不按「功能类型」做顶层分类，而是让用户建立不同的「工作场景（Spaces）」，例如：
    - **「日常捕捉与阅读」场景**：只挂载 `速记 + 稍后读`；
    - **「深度研发项目」场景**：挂载 `笔记 + 任务 + 日历 + 画布`；
    - **「私人生活（纯本地）」场景**：挂载 `本地日记 + 本地倒数日`。
  - 顶部或角落一键切换场景，整个工作区只浮现当前场景下安装的模块与对应数据。
- **移动端做法**：顶栏下拉切换场景（Space Switcher），底栏随当前场景动态改变显示的 3–4 个模块图标。

### 5 种替代导航形态综合对比表

| 替代形态 | 适配模块数量 | 跨模块联动体感 | 改造工程量 | 移动端体验 | 推荐组合角色 |
| :--- | :---: | :---: | :---: | :---: | :--- |
| **1. 通用多模块标签栏 (Universal Tabs)** | 1 ~ 20+ 均宜 | ⭐⭐⭐⭐ | **S–M**（复用 `NoteTabsBar`） | ⭐⭐⭐⭐ | **主工作区顶栏首选** |
| **2. 顶栏胶囊 + `⌘K` 启动器 (Top Pill)** | 2 ~ 6 个最佳 | ⭐⭐⭐ | **S** | ⭐⭐⭐⭐⭐ | **清爽极简默认模式** |
| **3. 模块化磁贴墙主页 (Bento Wall)** | 2 ~ 10 个 | ⭐⭐⭐⭐⭐ | **M**（升级 `DashboardHub`） | ⭐⭐⭐⭐⭐ | **作为 `/` 首页新标签页 (`⌘T`)** |
| **4. 多模块同屏分屏 (Split Panes)** | 任意 | ⭐⭐⭐⭐⭐ (最强) | **M–L**（需组件解耦 URL） | ⭐⭐⭐ (半屏 Sheet) | **二期进阶生产力杀手锏** |
| **5. 场景空间组装 (Contextual Spaces)** | 任意 | ⭐⭐⭐⭐ | **M** | ⭐⭐⭐⭐ | **适合区分「云端工作 vs 本地私密」** |

> **🌟 最佳组合推荐**：将 **形态 1（顶部通用多模块标签栏 `Universal Tabs`）+ 形态 3（点击 `+` 新建标签页时展示 `Bento 模块墙与模块商店`）+ 形态 4（支持将右侧标签页拖拽为右半屏 `Split View`）** 结合。这样既彻底干掉了笨重的左侧固定功能列表，又让已安装模块拥有最高效的入口与同屏联动舞台！


---

## 5. 推荐方案与渐进演进路线图

### 5.1 总体推荐：采用「方案二（微内核模块注册表 + 统一 `EntityRef` 软引用契约 + 双模存储驱动）」分 4 步渐进落地

为什么不一步到位直接重写底层数据库？因为 Organize 已经有非常扎实的业务深度（94 个迁移、协作编辑、离线队列、Tauri 刘海屏、画布乐观锁）。通过**「先收口模块注册表与新导航 → 再打通单模块纯本地 IndexedDB 驱动与本地备份 → 再用 `EntityRef` + 客户端协调器解耦跨存储联动 → 最后开放同屏分屏联动」**的四步走策略，每一步都能在 1–2 周内独立上线、独立验收、且随时可无损回退。

---

### 5.2 四阶段分步路线图（含涉及文件面、规模与回退机制）

#### 第一步（Phase 1 / MVP，可随时一键回退）：模块注册表微内核 + 按需安装/卸载 + 去左侧列表的新导航形态
- **目标**：不改任何业务表结构，先实现「笔记默认已装，其余 9 大功能模块（任务、日历、构思画布、稍后读、速记、导入文件、合集、经验、倒数日、图谱）由用户按需安装/卸载」，彻底消除未安装模块的后台偷跑请求，并上线「顶部通用多模块标签栏 + 新标签页 Bento 模块启动器」替代固定左侧栏。
- **核心动作**：
  1. 新建 `apps/web/lib/modules/manifest.ts` 与 `apps/web/lib/modules/registry.ts`：定义 10 个官方模块的 `ModuleManifest`（含依赖关系：如安装 `calendar` 自动激活 `tasks` 数据源）。
  2. 新增迁移 `095_user_module_settings.sql`（及 `localStorage` 启动镜像缓存），为老用户默认开启已有数据的模块，新用户默认仅装 `notes` 并在 Onboarding 提供模块勾选。
  3. **清理后台隐式耦合**：将 [`sidebar.tsx#L140`](file:///Users/k/Documents/ZCode/Organize/apps/web/components/layout/sidebar.tsx#L140) 顶层的 `useTaskRepository()` 移入任务模块内部；给 [`reminder-poller.tsx`](file:///Users/k/Documents/ZCode/Organize/apps/web/components/desktop/reminder-poller.tsx) 加 `isModuleInstalled('tasks')` 守卫。
  4. **收口 8 大入口**：改造 [`command-palette.tsx`](file:///Users/k/Documents/ZCode/Organize/apps/web/components/command-palette.tsx)、[`global-hotkeys.tsx`](file:///Users/k/Documents/ZCode/Organize/apps/web/components/layout/global-hotkeys.tsx)、[`quick-add.tsx`](file:///Users/k/Documents/ZCode/Organize/apps/web/components/quick-add.tsx)、[`today-view.tsx`](file:///Users/k/Documents/ZCode/Organize/apps/web/components/dashboard/today-view.tsx)、[`mobile.ts`](file:///Users/k/Documents/ZCode/Organize/apps/web/lib/navigation/mobile.ts)、[`notch-panel.tsx`](file:///Users/k/Documents/ZCode/Organize/apps/web/components/desktop/notch/notch-panel.tsx)，全部改为遍历 `useInstalledModules()`。
  5. **升级导航形态**：将 [`note-tabs-bar.tsx`](file:///Users/k/Documents/ZCode/Organize/apps/web/components/notes/note-tabs-bar.tsx) 泛化为全路由可见的 `UniversalWorkspaceBar`（支持固定模块胶囊 + 打开任意模块标签页 + `+` 号弹出 Bento 模块启动台与模块商店），支持在设置中一键切回经典左侧栏（100% 可回退）。
- **涉及文件面**：约 15–18 个前端文件 + 1 个迁移文件。
- **规模**：**S–M**（约 1–1.5 周）。
- **风险与回退**：极低风险；保留环境变量或用户偏好开关 `classicSidebarMode`，随时可退回原布局。

#### 第二步（Phase 2）：单模块「服务器 vs. 仅本地存储」双模驱动 + 本地自动滚动备份
- **目标**：让用户在安装模块或模块设置中，可为每个实体模块独立选择 `☁️ 服务器同步` 或 `💻 仅保存在本机`，并打通本地自动备份与单模块恢复。
- **核心动作**：
  1. 新建 `apps/web/lib/storage/local-db.ts`（基于 IndexedDB 封装与 Supabase 表结构同构的对象仓库 `OrganizeLocalVault`，内置 `revision` / `sync_version` 本地 CAS 校验与 `BroadcastChannel` 多窗口通知）。
  2. 将 [`lib/supabase/mock-client.ts`](file:///Users/k/Documents/ZCode/Organize/apps/web/lib/supabase/mock-client.ts) 与 [`lib/mock/api-shim.ts`](file:///Users/k/Documents/ZCode/Organize/apps/web/lib/mock/api-shim.ts) 提炼升级为生产级 `HybridStorageRouter`：按表名/路由归属的 `moduleId` 查找当前用户的 `storage_mode`，若为 `local` 则透明路由至 `OrganizeLocalVault`（并在本地模块下自动旁路 `lib/offline/*` 队列、置灰协作分享按钮）。
  3. **本地备份引擎**：新建 `apps/web/lib/backup/local-vault-backup.ts`，在 Tauri 端定时写入用户本地备份目录，在 Web 端支持 File System Access API 授权目录自动备份及单模块 `.json` 导入导出；改造 [`lib/backup/restore.ts`](file:///Users/k/Documents/ZCode/Organize/apps/web/lib/backup/restore.ts) 的 `validateRelationships()` 支持跨模块缺失外键软降级。
  4. 提供「云端 ↔ 本地」单模块数据双向迁移向导（拉取 → 校验 Checksum → 切换模式 → 可选清理源端）。
- **涉及文件面**：`lib/storage/*`、`lib/backup/*`、`lib/tasks/repository.ts`、`lib/canvas/repository.ts`、设置页 `/settings`。
- **规模**：**M**（约 2 周）。
- **风险**：浏览器清理站点数据可能导致纯本地 IndexedDB 丢失——必须通过 `navigator.storage.persist()` 申请持久化存储权限，并在 UI 强提醒用户开启本地文件夹自动备份（Tauri 桌面端则直接落盘本地文件系统，无此风险）。

#### 第三步（Phase 3）：跨模块统一 `EntityRef` 软引用协议 + 跨存储双向联动协调器
- **目标**：彻底攻克「模块 A 在服务器、模块 B 在本地」时的深度数据共享与双向联动。
- **核心动作**：
  1. 将构思画布的 [`source-ref.ts`](file:///Users/k/Documents/ZCode/Organize/apps/web/lib/canvas/source-ref.ts) 提炼为全项目通用的 `lib/entities/entity-ref.ts` 与 `EntityResolver`（支持跨云端/本地批量解析实体状态 + 快照回退）。
  2. **重构笔记 ↔ 任务保存管线**：在 [`tiptap-editor.tsx`](file:///Users/k/Documents/ZCode/Organize/apps/web/components/editor/tiptap-editor.tsx) 保存链路中引入 `NoteTaskSyncCoordinator`——当笔记与任务同在云端时仍可走 `save_note_with_tasks_v2` 快速路径；当两者分处云端与本地时，自动切换为「先存笔记（含任务快照属性）→ 再调本地/云端 `TaskRepository.syncBoundTasks`」的两阶段协调路径。
  3. **重构高亮转任务/笔记（042）与跨模块反链（078）**：新增通用软引用表 `entity_links`（云端 + 本地 IndexedDB 双边维护），解除 `highlights`、`lessons` 等表对跨模块实体的数据库硬触发器拦截。
  4. **联邦查询层**：将日历（`Calendar` 消费 `Tasks` + `Countdown` + 笔记日期）、工作台（`TodayView` / `ReviewView`）、回收站（`/trash`）、全局搜索（`⌘K`）统一改为客户端联邦归并查询。
- **涉及文件面**：`lib/entities/*`、`components/editor/*`、`lib/notes/*`、`lib/tasks/*`、`components/canvas/use-source-status.ts`、`app/api/trash/route.ts` + 1 个解耦外键约束的迁移文件。
- **规模**：**M–L**（约 2 周）。

#### 第四步（Phase 4）：多模块同屏分屏工作区（Split Panes）与场景空间（Spaces）
- **目标**：支持将任意两个已安装模块（如「左笔记 + 右日历」或「左稍后读 + 右构思画布」）在同一个窗口内左右并排打开，通过 `DomainEventBus` 实现拖拽引用与毫秒级同屏联动。
- **规模**：**M**（约 1.5–2 周）。

---

### 5.3 哪些是不可逆决定（必须先让 Kode 拍板）

以下 **3 项架构决定** 一旦写入生产数据库或发布给用户，后续逆转成本极高，必须在动手写代码前由 Kode 拍板：

1. **数据库跨模块外键的去留（硬外键 vs. 逻辑软引用 URI）**：
   - 一旦允许「模块 A 存服务器、模块 B 存本地」，云端 Postgres 表之间的跨模块硬外键（如 `tasks.note_id`、`highlights.task_id`、`lessons.task_id`）就**必须解除强制外键约束（改为逻辑 UUID + 快照）**。解除后，数据库层不再自动执行 `ON DELETE SET NULL`，改由应用层与软引用索引维护。
2. **备份文件格式升级（v9 全量单包 → v10 模块化多包信封）**：
   - 本地模块与云端模块分离后，备份格式一旦升级为支持「单模块独立备份包 + 悬空引用容忍」，老版本的全量恢复逻辑将不再适用，需确立向后兼容策略。
3. **模块粒度切分标准（特别是「资料库 Library」与「待办工作台 Tasks」的拆分粒度）**：
   - 模块 ID 一旦写入用户的配置表与 `organize://<moduleId>/<entityId>` 引用协议中，就成为持久契约，不能轻易改名或合并。

---

### 5.4 需要 Kode 回答的关键问题（共 6 个）

为了将上述架构转化为可直接执行的开发排期，请 Kode 拍板以下 **6 个核心问题**：

1. **【模块切分粒度】** 目前代码里「资料库 (`/library`)」聚合了 **稍后读、速记、导入文件、合集** 四项，「待办 (`/tasks`)」聚合了 **任务、日历、倒数日、经验** 四项。在模块化后，你是希望把它们拆成 **10 个完全平级的独立可安装模块**（例如用户可以只装「速记」不装「稍后读」，或只装「日历」不装「经验」），还是保留「资料库」为大模块、里面再按子模块开关？
2. **【「日历」与「任务」的关系定位】** 代码中日历与任务 100% 共用同一张 `tasks` 表。如果用户**只安装「日历」而不安装「任务列表」**，你期望的是：日历依然使用同一套底层任务数据引擎（只是不显示待办列表 UI），并且日历的「本地/服务器存储位置」与任务模块绑定一致吗？
3. **【混合存储下的跨设备查看预期】** 当用户把「笔记」存在**服务器**、把「任务」存在**Mac 本地**，并在云端笔记里关联了一条本地任务；当他在 **手机端** 打开这篇云端笔记时（手机无法访问 Mac 本地的任务库），显示**「最后一次在 Mac 保存时的任务标题与勾选状态快照（只读，标注存储在其他设备本地）」**，这个降级体验是否符合你的预期？
4. **【纯本地模块的协作与分享边界】** 当某个模块（比如某组笔记或任务）被用户设为「仅保存在本地」时，直接**禁用该模块数据的「多人实时协作、团队空间共享、生成公开网页链接、服务端定时推送提醒」**（除非用户先点一键迁移到服务器），这个限制你可以接受吗？
5. **【去左侧列表的首选导航形态】** 在第 4 节给出的 5 种替代方案中，你更倾向于哪一种作为默认主界面？
   - **选项 A**：像浏览器一样的**「顶部通用多模块标签栏 + 点击 `+` 展开模块启动台/Bento 墙」**（最大化创作面积，升级自现有笔记标签栏）；
   - **选项 B**：**「顶部居中胶囊切换条（常驻 3–5 个模块）+ `⌘K` 模块抽屉」**；
   - **选项 C**：进入应用先看**「可拖拽 Bento 模块磁贴主页墙」**，点击磁贴进入对应模块，配合可并排分屏（Split View）。
6. **【模块范围】** 近期规划中是否**只需要支持官方内置模块**（由我们在代码库开发好、用户按需开启/安装），还是有让外部用户自己写 JS 代码上传安装「第三方模块」的诉求？

---

## 6. 代码确认项与架构推演项对照清单

为保证评审透明度，以下严格区分哪些事实是本次通过直接阅读源码确认的，哪些是基于代码现状做的架构推演：

### 6.1 `[已读代码确认]` 的事实清单
1. **入口与导航硬编码现状**：
   - 桌面侧栏 [`apps/web/components/layout/sidebar.tsx`](file:///Users/k/Documents/ZCode/Organize/apps/web/components/layout/sidebar.tsx) 硬编码 `navItems`，且在 L140 无条件调用 `useTaskRepository()` 导致任何页面挂载侧栏都会拉取全量任务与回收站任务 RPC。
   - 主布局 [`apps/web/app/(main)/layout.tsx`](file:///Users/k/Documents/ZCode/Organize/apps/web/app/(main)/layout.tsx) 无条件挂载全部全局桥接组件；[`note-tabs-bar.tsx`](file:///Users/k/Documents/ZCode/Organize/apps/web/components/notes/note-tabs-bar.tsx) 仅在 `/notes/[id]` 渲染。
   - 命令面板 [`apps/web/components/command-palette.tsx`](file:///Users/k/Documents/ZCode/Organize/apps/web/components/command-palette.tsx) 硬编码 `NAV_ITEMS`、6 表并发搜索（L204–L280）与 3 项快速新建（L533–L579）。
   - 全局热键 [`apps/web/components/layout/global-hotkeys.tsx`](file:///Users/k/Documents/ZCode/Organize/apps/web/components/layout/global-hotkeys.tsx)、快速捕捉 [`apps/web/components/quick-add.tsx`](file:///Users/k/Documents/ZCode/Organize/apps/web/components/quick-add.tsx)、移动端导航 [`apps/web/lib/navigation/mobile.ts`](file:///Users/k/Documents/ZCode/Organize/apps/web/lib/navigation/mobile.ts) 均硬编码了各模块入口。
   - Tauri 桌面壳 [`desktop/src-tauri/src/main.rs`](file:///Users/k/Documents/ZCode/Organize/desktop/src-tauri/src/main.rs) 硬编码托盘菜单与 `note`/`task` 深链；刘海屏 [`notch-panel.tsx`](file:///Users/k/Documents/ZCode/Organize/apps/web/components/desktop/notch/notch-panel.tsx) 硬编码拉取速记与今日任务；[`reminder-poller.tsx`](file:///Users/k/Documents/ZCode/Organize/apps/web/components/desktop/reminder-poller.tsx) 每 5 分钟无条件轮询 `/api/tasks/due-soon`。
2. **跨模块数据耦合现状**：
   - 任务与日历共用 `public.tasks` 表与 [`useTaskRepository`](file:///Users/k/Documents/ZCode/Organize/apps/web/lib/tasks/repository.ts)。
   - 笔记保存通过 [`065_collaboration_save_rpc_v2.sql`](file:///Users/k/Documents/ZCode/Organize/supabase/migrations/065_collaboration_save_rpc_v2.sql) 的 `save_note_with_tasks_v2` 在单个 Postgres 事务内同时锁定并修改 `notes`、`tasks`、`task_item_refs` 三张表。
   - 稍后读高亮通过 [`042_highlight_reference_links.sql`](file:///Users/k/Documents/ZCode/Organize/supabase/migrations/042_highlight_reference_links.sql) 触发器与 RPC 强校验 `notes` 与 `tasks` 表外键。
   - 构思画布通过 [`lib/canvas/source-ref.ts`](file:///Users/k/Documents/ZCode/Organize/apps/web/lib/canvas/source-ref.ts) 与 [`use-source-status.ts`](file:///Users/k/Documents/ZCode/Organize/apps/web/components/canvas/use-source-status.ts) 实现了无外键的 JSON 快照软引用 + 批量存活探测。
   - 资料库统一查询 [`089_library_unified_query.sql`](file:///Users/k/Documents/ZCode/Organize/supabase/migrations/089_library_unified_query.sql) 与回收站 [`086_canvas_trash.sql`](file:///Users/k/Documents/ZCode/Organize/supabase/migrations/086_canvas_trash.sql) 在 PG 服务端执行跨表 `UNION ALL`。
3. **存储、离线、备份与插件现状**：
   - 全项目目前仅构思画布草稿 [`lib/canvas/draft.ts`](file:///Users/k/Documents/ZCode/Organize/apps/web/lib/canvas/draft.ts) 使用了 IndexedDB；其余离线队列（[`note-queue.ts`](file:///Users/k/Documents/ZCode/Organize/apps/web/lib/offline/note-queue.ts)、[`task-queue.ts`](file:///Users/k/Documents/ZCode/Organize/apps/web/lib/offline/task-queue.ts)）均存于 `localStorage`。
   - 现有 [`mock-client.ts`](file:///Users/k/Documents/ZCode/Organize/apps/web/lib/supabase/mock-client.ts) 与 [`api-shim.ts`](file:///Users/k/Documents/ZCode/Organize/apps/web/lib/mock/api-shim.ts) 提供了客户端层拦截 Supabase 与 `/api/*` 请求的现成机制，但后端为内存 `mockDb`。
   - 备份恢复 [`lib/backup/schema.ts`](file:///Users/k/Documents/ZCode/Organize/apps/web/lib/backup/schema.ts)、[`restore.ts`](file:///Users/k/Documents/ZCode/Organize/apps/web/lib/backup/restore.ts) 与 [`091_import_ownership_backup.sql`](file:///Users/k/Documents/ZCode/Organize/supabase/migrations/091_import_ownership_backup.sql) 强校验 33 张表外键闭合，且 `restore_backup_v2_full` 要求目标账号全表为空。
   - 现有插件系统 [`packages/plugin-sdk/src/index.ts`](file:///Users/k/Documents/ZCode/Organize/packages/plugin-sdk/src/index.ts) 仅面向编辑器工具栏、侧栏小面板与抓取处理，在 [`app/(main)/plugins/page.tsx`](file:///Users/k/Documents/ZCode/Organize/apps/web/app/(main)/plugins/page.tsx) 切换开关需调 `window.location.reload()`。

### 6.2 `[架构推演/设计方案]` 的内容清单
1. **模块注册表与双写缓存设计**：新增 `user_module_settings` / `workspace_modules` 表及 `localStorage` 启动镜像。
2. **双模存储引擎路由设计**：将 `mock-client` + `api-shim` 或各模块的 `Repository` 扩展为支持 `SupabaseDriver` 与 `IndexedDBDriver` / `TauriSQLiteDriver` 按模块动态分流。
3. **跨存储联动解耦方案**：用通用 `EntityRef`（`organize://<moduleId>/<entityId>` + 快照）+ 客户端两阶段协调器（`NoteTaskSyncCoordinator`）+ 客户端联邦查询归并器替代跨模块 PG 原子事务与服务端 `UNION ALL`。
4. **备份合同 v10 升级方案**：`ModularBackupEnvelope` 分模块备份包与本地文件系统自动滚动备份。
5. **5 种去左侧栏导航形态及 4 阶段演进路线工期估算（S/M/L）**。
