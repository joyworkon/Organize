# REPORT-kimi — 项目级模块化功能平台可行性研究（v2）

- 日期：2026-10-31
- 作者：kimi（独立研究，未参考任何同目录/旧版报告）
- 方法：只读代码。三个并行调查面（导航与入口 / 数据层与后端 / 跨功能共享）+ 对关键文件的一手精读（`sidebar.tsx`、`command-palette.tsx`、`dashboard-hub.tsx`、`packages/plugin-sdk/src/index.ts` 等）
- 标注约定：**【确认】** = 读代码核实（附文件路径）；**【推测】** = 基于代码事实的推断或设计判断

---

## 一页结论

**需求重述**：把笔记、任务、日历、画布、资料库等做成**平级、可按需安装**的项目级模块；每个模块的数据可选存服务器或仅存本地（本地要可备份）；模块间要**真联动**（任务出现在日历、笔记/画布引用任务），不只是跳链接；装了模块后入口**不一定堆在左侧列表**，形态待定。

**可行性三判断**：

| 维度 | 结论 | 一句话理由 |
|---|---|---|
| 产品形态 | **可行** | 功能在代码里已是事实上的平级模块（路由/表/组件按域整齐切分），且入口已经历两轮收敛（D06、阶段 C），「默认装笔记、其余可选」与现状兼容 |
| 技术 | **有条件可行** | 安装状态注册表、入口过滤、路由守卫都好做；但 Next 静态路由无法真卸载、全站没有用户设置表、没有 IndexedDB，这三件事都要新建 |
| 数据与权限 | **有条件可行（最大难点）** | 现有全部联动（任务↔日历、任务↔笔记双链、收藏/垃圾箱/搜索聚合）都建立在「同库同事务」上；「模块 A 在服务器、模块 B 在本地」会打断 FK/JOIN/原子 RPC，必须退化为「软引用 + 最终一致投影」，这是架构性改变，不是加开关 |

**推荐路线**（详见 §5）：方案 A「功能开关」立即做（S，可回退，默认全开零迁移）→ 方案 B「官方模块注册表 + 数据位置选择」分三步走（注册表与模块页 → 以速记为试点的本地存储 → 软引用联动）；方案 C「模块平台/第三方」暂缓；「本地优先整体转向」明确否决。

**六个硬伤**（详见 §2.4）：① 无用户设置表；② 路由只能守卫不能卸载；③ 跨存储联动打断事务/FK，必须接受最终一致；④ 协作/分享/cron 提醒/备份全部假设数据在服务器；⑤ 全站无 IndexedDB，localStorage 不堪做正式本地库；⑥ 移动端是远程加载 web——清站点数据即丢，本地模块必须配显式导出。

**给 Kode 的 6 个问题**在 §5.4，其中「本地模块是否永远放弃协作/分享」和「卸载时数据怎么办」是**不可逆决定**，必须在动工前拍板。

---

## 1. 现状盘点

### 1.1 功能入口在六处各自如何定义【全部确认】

**侧边栏**（`apps/web/components/layout/sidebar.tsx`）
- 一级导航是**模块级硬编码数组** `navItems`（:74-83）：工作台 `/`、资料库 `/library`、笔记 `/notes`、构思画布 `/canvas`、待办 `/tasks`、垃圾箱 `/trash`、设置 `/settings`。
- 条件项三个（:86-93，`:167-182` 的 `visibleNavItems` 计算）：收藏夹（恒插入资料库之后）、与我共享（`useHasSharedNotes()` 有数据才显示）、协作空间（`useHasTeamWorkspaces()`）。**显隐由数据 presence 驱动，不存在任何按用户设置显隐导航项的机制**。
- 三个一级项带折叠分组（状态存 localStorage）：资料库（⚡快速记录 + 标签快捷列表前 20 + 管理标签入口，:459-562）、待办（内嵌 `TaskSidebar` 清单树，:564-632）、笔记（行内新建 + 树/最近 5 篇，:633-732）。整个侧栏可收成纯图标。
- 入口收敛已有两轮先例（:69-73 注释）：图谱收进笔记页「更多」菜单、插件收进设置、经验并入待办、速记并入资料库（旧路由全部保留重定向）。

**命令面板**（`apps/web/components/command-palette.tsx`）
- 静态 `NAV_ITEMS` 13 项（:79-94，含 "G T" 这类快捷键展示文本），effect 里注册进 `commandRegistry`（:317-329，`lib/commands/registry.ts` 是纯 TS 单例）。
- **已有「命令可动态注册」机制【确认，对模块化极重要】**：插件经 `ctx.registerCommand` 贡献的命令与导航命令同面板渲染（:972-976），停用自动注销（Obsidian register* 语义，plugin-sdk :136-139）。
- 跨实体统一搜索【确认】：reading_items / notes / tasks / lessons / tags / memos **六表并行 ilike**，各限 8 条（:521-561）；全部直连 supabase-js，无统一搜索 API。
- 「快速新建」组硬编码三项：粘贴链接到稍后读 / 新建笔记 / 新建画布（:957-970）。

**全局热键**（`apps/web/components/layout/global-hotkeys.tsx`）
- `GOTO_ROUTES`（:22-39）是 g 序列唯一注册表：g h/g l/g n/g c/g d/g e/g m/g g/g f/g t/g r/g s/g p。帮助弹窗由此派生。
- 页面级热键**分散在各页面组件**（n、/、v、m 等，library/notes/tasks/calendar/notes/[id]/lessons 各自 `useHotkey`）——模块化时这部分没法集中开关，只能随页面守卫自然消失【确认】。
- 桌面壳 Rust 层另有 ⌘⇧S（快速保存）、⌘⇧M（刘海小窗）两个真全局键【确认，`desktop/src-tauri/src/main.rs` / `notch.rs`】。

**移动端**（`mobile/` + `components/layout/mobile-navigation.tsx`）
- Capacitor 壳 `server.url` 指向生产 web 远程加载（`mobile/capacitor.config.ts`），`mobile/www` 只是占位——**移动端与 web 完全同一套导航**【确认】。
- 移动端形态 = 顶栏（汉堡 + 标题 + 搜索 + 情境「+」）+ Dialog 抽屉（抽屉里复用同一个 `NavContent`，`sidebar.tsx:818-835`）。**没有持久底部 tab 栏**（`MobileBottomBar` 只是页面级上下文条容器）【确认】。

**桌面壳**（`desktop/`，Tauri v2，productName "Cairn"）
- 生产 `frontendDist` 直接指向 `https://organize-web.vercel.app`——**整包远程加载 web，不内置前端**（`desktop/src-tauri/tauri.conf.json`）【确认】。
- 桌面端**无独立导航定义**，入口只有：托盘菜单（快速记录/显示主窗口/打开速记/退出）、两个全局键、deep link 白名单两段式（`organize://note/<id>`、`organize://task/<id>`，main.rs）、刘海小窗（`notch.rs` 双 webview 都加载 web 路由 `/desktop/notch`，web 侧按窗口 label 分角色渲染 trigger/panel，面板底部 5 个快捷链 `NOTCH_QUICK_LINKS` 硬编码于 `lib/desktop/notch.ts:43-47`）【确认】。
- 推论：任何「模块入口」改动只需改 web，桌面/移动自动跟随；但 deep link 白名单与刘海快捷链是**第二处需要按安装态过滤的硬编码清单**。

**工作台首页**（`app/(main)/page.tsx` → `components/dashboard/dashboard-hub.tsx`）
- `DashboardHub` 三视图 tab（今天/回顾/统计，`?view=today|review|stats`），`/stats`、`/review` 旧路由重定向至此——**「路由保留 + 重定向保旧链」在本仓库是成熟先例**【确认】。今天/回顾/统计视图都是跨表客户端聚合（tasks、notes、reading_items、memos、highlights、favorites）。

**路由与鉴权骨架**
- 路由组：`(auth)` 免鉴权、`(main)` 全保护（`middleware.ts`，免登录清单 :10-32 含 `/s/`、`/desktop`、`/api/public-share/` 等；mock 模式整体跳过）【确认】。
- `(main)/layout.tsx` 统一挂载：Sidebar、GlobalHotkeys、CommandPalette、NoteTabsBar（实际只在 `/notes/[id]` 渲染，`:128` 守卫）、QuickAdd（⌘N FAB）、各平台 Bridge、PluginBootstrap。

### 1.2 功能域 → 路由 / 表 / API / 组件映射【确认】

| 域 | 路由 | 核心表（迁移号） | API | 备注 |
|---|---|---|---|---|
| 工作台 | `/`（today/review/stats 三视图） | 无自有表，聚合各域 | `/api/stats` | 纯聚合，天然是「模块墙」候选载体 |
| 稍后读 | `/library`（?view=all/reading/memos）、`/library/[id]`、`/inbox`→重定向 | reading_items(001)、item_tags、highlights(014) | `/api/scrape`、`/api/library/items`(089 RPC) | 收集唯一入口 `lib/reading/collect.ts`，五入口薄壳 |
| 速记 | `/library?view=memos`（`/memos`→重定向） | memos(055)、memo_notes(075) | `/api/memos*` | #tag 存 memos.tags 数组，**与 tags 表不打通**（055 GIN，仅转笔记时 upsert） |
| 笔记 | `/notes`、`/notes/[id]` | notes(001+)、note_tags(005)、note_versions(010)、评论建议(004)、note_links(078 派生)、note_ydocs(067 仅 RPC) | `/api/notes*` | TipTap 编辑器；协作经 collab-server，未配置则乐观锁 |
| 构思画布 | `/canvas`、`/canvas/[id]` | canvas_documents(085) | `/api/canvases*`（CAS `canvas_document_patch`） | 块类型含 materialCard，只引用 reading/memo，**不能引用笔记/任务**（`lib/canvas/model.ts`） |
| 待办 | `/tasks`（?scope/list）、`/tasks/[id]`、`/tasks/calendar`、`/tasks/countdown`、`/tasks/search`、`/tasks/lessons`（`/lessons`→重定向） | tasks/lessons(012)、task_checklists(013)、task_item_refs(030)、task_lists 等(033)、countdown_days(034)、task_dependencies(041)、update_task_atomic(059) | `/api/tasks/due-soon` | **日历就是 tasks 表按日期渲染，无独立日历表**；倒数日独立小表 |
| 标签 | `/tags` | tags(001) + 四张关联表 | `/api/tags*` | 一表多态关联，无统一查询 |
| 收藏夹 | `/favorites` | favorites(016，target_type∈reading/note/task) | 无（直连） | 多态三元组，仅三种实体 |
| 图谱 | `/graph` | 无自有表（notes 内链 + parent_note_id + task_dependencies） | 无 | 纯派生视图 |
| 分享/协作 | `/shared`、`/spaces`、`/s/[token]`、`/invites/[token]` | shares(006+)、workspaces/resource_acl(063)、share_invites(071) | `/api/share*`、`/api/public-share/*` | `resource_role()` 唯一判权链（063） |
| 垃圾箱 | `/trash` | 无自有表（8 类软删除） | `/api/trash`→`mutate_trash` RPC | 覆盖 note/reading/task/lesson/database/countdown/memo/canvas |
| 插件 | `/plugins`（入口已收进设置） | plugins(001，config jsonb per user) | `/api/plugins*` | 现有插件系统是「能力插件」，不是「功能模块」 |
| 设置 | `/settings` | user_ai_settings(045，仅经 `/api/ai/settings`) | 多个 | 无通用用户设置表；外观偏好存 localStorage |
| 集合/导入 | `/library` 内视图 | collections/collection_items(092)、import_tasks/import_files(090-091)、digest_sources(093) | `/api/collections*`、`/api/imports*` | collections 是「三选一 FK 引用型」，软删来源显示「不可用」 |

zustand store 仅 4 个：插件、画布、笔记标签页、toast——**状态管理极轻，模块状态没有既有负担**【确认】。

### 1.3 已有的跨功能数据共享（联动早已大量存在）【确认】

- **任务↔日历**：`/tasks/calendar` 直接渲染 tasks 表（`useTaskWorkspaceData` 一次拉全量，前端按 schedule/due 过滤进月视图），同屏叠加 countdown_days。任务提醒：task_reminders + web_push_subscriptions + 幂等投递队列（039，skip-locked）+ GitHub cron 每 15 分钟打 `/api/cron/task-reminders` + 浏览器本地通知兜底（`lib/tasks/notifications.ts`）。
- **任务↔笔记双链**：030 `task_item_refs`（task_id+note_id+block_id）+ 031/038/051 `save_note_with_tasks` 原子 RPC——保存笔记时从 content 提取 TaskItem 绑定块**同事务重建引用**；编辑器 `task-item-linked.ts` 勾选回写 tasks.status；反向 tasks.note_id 是任务「便签」。
- **笔记内链/反链**：078 `note_links` 派生边表（触发器维护，客户端无权限，不进备份）+ `get_note_backlinks_v2`（带 `resource_role` 授权）；074 LIKE 全扫旧 RPC 留作回退。`get_linked_content_states`（043）返回 active/deleted/missing——**引用健康状态探测的现成先例**。
- **同步块**：`synced_blocks`（027）+ revision CAS `synced_block_patch`（073），跨笔记共享内容，BroadcastChannel 同源广播。
- **数据库块**：`db_databases`/`db_rows`（028/029/050），笔记内嵌或整页，行随库可见性。
- **收藏**：favorites 多态三元组（reading/note/task），页面按类型批量 `.in()` 三表 join。
- **高亮**：highlights 挂 reading_items（014），042 起可经 RPC 原子转为笔记或任务并保留来源引用。
- **速记转笔记**：075 `memo_notes` + `convert_memo_to_note`（单事务：建笔记 + 关联 + #标签落地 tags/note_tags，幂等）。
- **事件总线两套**：①插件总线 `appEvents`（`lib/plugin/events.ts`，契约在 plugin-sdk `AppEventMap`，**仅 5 个事件**：note:saved/opened、reading:item-created/status-changed、task:completed）；②DOM CustomEvent 一族（`organize:notes-changed`、`organize:tasks-changed`、`organize:tags-changed`、`organize:command-palette` 等十余个，用于跨组件刷新）。
- **聚合视图**：命令面板六表搜索、工作台三视图、图谱（笔记内链+任务依赖）、统计/回顾、垃圾箱 8 类统一 `mutate_trash`——全部是「同库直查」。

### 1.4 数据现在存在哪【确认】

- **服务器（Supabase Postgres）**：全部业务数据。备份合同 `lib/backup/schema.ts` v9 覆盖 39 张表（上限 10MB/单表 1 万行/共 5 万行）；**不进备份**：shares/workspaces/resource_acl 等协作面（跨账号无 remap 语义）、note_ydocs（可从 notes.content 重建）、note_links（派生，触发器重建）、user_profiles。恢复走 `/api/backup/restore` → `restore_backup_v2_full` RPC（恢复到空账户）。
- **本地**：**只有 localStorage**——离线队列四件套（note 创建/删除、task CRUD v2 带 sync_version、memo 创建，`lib/offline/*`）+ UI 偏好（侧栏折叠、主题、最近搜索等）。**全站无 IndexedDB**【确认】。`public/sw.js` 只做页面缓存与离线回退页。
- **附件**：Storage buckets（images 002 / attachments 026 / import-files 090）。
- **协作态**：note_ydocs 仅服务端 RPC（067 revoke 客户端全部权限），collab-server 经 `get_note_ydoc`/`save_note_ydoc` 读写；web 端 `NEXT_PUBLIC_COLLAB_WS_URL` 未配置或 mock 时整页降级回乐观锁主链【确认，`hooks/use-note-collab.ts:47`】。
- **mock 后端**：内存 mockDb（`lib/supabase/mock-client.ts`）+ fetch 拦截 api-shim（笔记版本/评论/建议/memos/trash/canvases 等）；AI、upload、databases 明确 501。

---

## 2. 可行性判断（核心）

### 2.1 产品形态可行性：**可行**【推测，基于确认事实】

- 代码里的功能域切分已经高度模块化：每个域有独立路由段、独立表族、独立组件目录，跨域交互都经过明确的窄口（collect.ts、save_note_with_tasks、mutate_trash、appEvents）。把「域」重新包装成「模块」是命名与治理问题，不是结构重构。
- 「笔记是默认安装的模块」与现状兼容：笔记是唯一被五个收集入口、双链、反链、协作同时依赖的域，把它定为「核心不可卸载模块」几乎不损失灵活性【推测】。
- 入口收敛已有产品先例（图谱→笔记页菜单、插件→设置、速记→资料库），用户对「功能不一定在一级导航」不陌生。
- 风险点：「安装/卸载」对普通用户是重心智（Obsidian/VS Code 用户熟悉，大众用户未必），需要默认全装 + 不打扰的降级叙事【推测】。

### 2.2 技术可行性：**有条件可行**

#### a. 模块注册表 / 安装状态放哪，装/卸的影响面

**落点现状【确认】**：全站**没有通用用户设置表**——AI 设置走 `user_ai_settings`（045，且 057 起客户端无表权限、只能走 `/api/ai/settings`）；插件配置在 `plugins.config`；主题在 localStorage；笔记/阅读偏好在资源行上。因此模块安装状态需要**新建表**（如 `user_module_settings(user_id, module_id, installed, storage_location, config jsonb)`），RLS 照抄既有模式即可，无技术障碍。协作空间级设置同理可挂在 workspaces 下，但 063-066 的 ACL 只覆盖资源行，不覆盖「空间功能开关」，需要新策略【推测】。

**装/卸对各子系统的影响**（全部【确认】事实 + 少量推测）：

| 子系统 | 影响 | 改造难度 |
|---|---|---|
| 侧栏 | `visibleNavItems` 已是 memo 计算（sidebar.tsx:167-182），加一个「按安装态过滤」即可；三个分组（资料库/待办/笔记）随模块整体出现/消失 | 小 |
| 命令面板 | `NAV_ITEMS` 注册处（:317-329）按安装态过滤；六表搜索（:521-561）按安装态裁剪查询路数 | 小 |
| 全局热键 | `GOTO_ROUTES` 集中可过滤；**页面级热键分散**在各页，随路由守卫自然失效，无需单独处理 | 小 |
| 路由 | **Next 静态路由无法运行时卸载【确认硬伤】**：只能做「未安装守卫」组件（模块页 = 检查安装态 → 未装则显示「安装此模块」或重定向工作台）。`/s/[token]` 公开分享页等服务端路由同样需要守卫 | 中 |
| 后台查询/同步 | ReminderPoller、工作台聚合、命令面板搜索、侧栏 presence 探测都要按安装态跳过对应表查询 | 小-中 |
| 桌面壳 | deep link 白名单（note/task 两段式）与刘海 `NOTCH_QUICK_LINKS` 硬编码，需按安装态过滤或优雅降级；托盘菜单在 Rust 侧【确认】 | 中 |
| 离线队列 | 按 user_id 隔离的队列 key 已有先例，模块卸载时队列需排空或保留待重装 | 小 |
| mock | api-shim 与 mockDb 需同步认识模块概念，否则 mock 开发体验断裂 | 小-中 |

**卸载语义**是真正的分叉点【推测】：「卸载 = 隐藏入口、数据保留」（安全、可回退、实现简单）vs「卸载 = 删除数据」（释放空间、符合部分用户预期、危险且不可逆）。建议默认前者，后者作为显式二次确认的进阶操作。这是必须 Kode 拍板的不可逆决定之一（见 §5.4）。

### 2.3 数据与权限可行性：**有条件可行（核心难点）**

#### b. 「每个模块可选服务器或仅本地」与现有合同的共存（**最大难点**）

现有体系的不变量是「**服务器是唯一真相**」：RLS 行级隔离、原子 RPC 同事务写多表、CAS revision、备份逐表 select、cron 推送、collab-server 经 RPC 读写 ydoc——全部假设数据在 Postgres【确认，见 §1.4】。

逐合同冲突分析：

| 合同 | 与「仅本地模块」的冲突 | 出路【推测】 |
|---|---|---|
| RLS/权限 | 本地数据无服务端权限问题（本身就是优点），但也无法被分享/协作/公开链接触达 | 明确产品语义：本地 = 私有不可分享。`resource_role()` 只认服务器实体 |
| 备份 | 备份是客户端逐表 select 服务器（export-data.ts）——本地模块天然不在其中 | 需求允许「本地备份」：本地模块走显式导出（JSON 文件），或合并进同一备份文件（客户端双源合并，可行但要改 schema 版本 v10） |
| 离线队列 | 已有「本地暂存+回放」模式（task-queue 带 expected_sync_version）——**这是本地模块写路径的现成雏形** | 本地模块把「回放」终点从 Supabase 换成本地库即可 |
| 协作 ydoc | 仅笔记有协作；本地模块无协作 | 可接受：本地模块声明 `collaboration: false` |
| cron 提醒/推送 | 本地任务无服务端 cron（`/api/cron/task-reminders` 查的是服务器表） | 已有本地通知兜底先例（`lib/tasks/notifications.ts`）；本地模块只能本地提醒，app 不在前台则不响 |
| 搜索/统计/收藏/垃圾箱/图谱 | 全部是同库直查/join（命令面板六表 ilike、favorites 三表 in 查询、mutate_trash 8 类 RPC） | 每处聚合都要「双源合并」——工作量真实存在但模式统一（见下「适配器」） |
| 存储介质 | 全站无 IndexedDB，localStorage 容量/持久性无保证（iOS 可驱逐） | 本地模块必须引入 IndexedDB（Dexie 等）——新增一个基础设施层 |
| 移动端 | Capacitor 远程加载 web，本地数据存于 webview 沙盒，清站点数据即丢 | 必须配显式导出备份，否则「本地保存」在移动端等同于脆弱存储 |

**模块 A 在服务器、模块 B 在本地时的联动（难点之难）**【深入分析，机制【确认】+ 方案【推测】】：

现状联动 90% 靠四种同库原语：
1. **同事务多表写**：`save_note_with_tasks` 保存笔记时原子重建 task_item_refs；`convert_memo_to_note` 单事务建笔记+关联+落地标签。
2. **外键约束**：collections 三选一 check（reading_item_id|memo_id|import_file_id 恰一非空）；task_item_refs 复合外键要求 user_id 一致（065）。
3. **同库 JOIN/批量 in 查询**：favorites 三表装配、命令面板六表并行、library_items UNION ALL（089）。
4. **数据库触发器维护派生索引**：note_links（078）。

跨存储后这四种原语**全部失效**：浏览器 IndexedDB 与远端 Postgres 之间没有事务、没有 FK、没有 JOIN、没有触发器。这不是工作量问题，是一致性模型的改变。

可行的替代机制（按推荐度排序）：

1. **软引用 + 健康状态探测**（首推，几乎全是现成模式）：引用方只存 `urn:organize:<type>:<id>` 字符串与渲染所需的**冗余快照**（标题、图标），运行时经「实体解析适配器」按需解析——解析不到就显示「不可用」。现成先例：`get_linked_content_states`（043）的 active/deleted/missing、`internal-link-state.ts` 的失效装饰、collections 软删来源显示「不可用」、digest_sources 已在用 `urn:organize:digest:*` URN（093）。软引用下「任务出现在日历」= 日历读取任务适配器（本地/服务器双源合并）而不是 join 一张表。
2. **事件 + 物化投影**：模块间不直接互查，而是订阅事件（appEvents 已有，但仅 5 个事件、且是插件语境），各自维护只读投影（如日历维护「今日任务」投影）。优点：彻底解耦；缺点：最终一致、断链常见、双写边界复杂。建议只在「跨存储联动」场景使用。
3. **方向性约束**（强烈建议）：定义「核心模块」（笔记、任务）永远服务器侧且不可卸载；「外围模块」（速记、画布、图谱、统计等）可选本地。联动边只允许「外围 → 核心单向引用」，核心模块永不反向 FK 到外围数据。这把最危险的「双向跨存储引用」从设计空间里消掉，与现状（画布 materialCard 只引用 reading/memo、favorites 单向多态）方向一致。
4. **反模式警示**：不要试图做「本地↔服务器双向同步引擎」（CRDT 全量下沉）——那是方案 D，与现有协作/备份/权限合同全面冲突，工程量是重写后端。

#### c. 模块间共享数据的机制与卸载善后

- **统一实体模型**：不需要大统一表。需要的是**统一实体引用**（URN）+ **统一实体解析契约**（每模块暴露 `resolve(urn) → {status, snapshot}`、`search(query)`、`list(filter)` 三个适配器方法）。命令面板的六表搜索聚合点、收藏夹的按类型装配点，就是这个契约的两个现成化身【推测，基于确认代码】。
- **事件总线**：`appEvents`（plugin-sdk AppEventMap）是正确的种子，但需从「插件语境」升级为「模块语境」并扩充事件表（任务改期、速记转换、收藏变化等）。DOM CustomEvent 一族（organize:*）保留为 UI 刷新层，不进入模块契约【推测】。
- **权限边界**：简单规则——**凡涉及多用户的（分享、协作、公开链接、resource_acl），只允许服务器侧实体参与**；本地模块的对外出口只有「导出」和「转为服务器实体」（现成先例：memos→notes 的 `convert_memo_to_note`、highlights→笔记/任务的转换 RPC——「本地→服务器晋升通道」可以照这个模式做）。
- **卸载善后**：软引用体系下，卸载 = 该模块适配器下线，所有指向它的 URN 解析为「模块未安装」态（UI 用 missing 装饰的现成模式渲染）。派生索引（如未来的跨模块 link 索引）按「指向不可用实体的边跳过」重建。数据本体默认保留（无论服务器表还是本地库），重装即恢复【推测】。

#### d. 第三方模块可行性

- **仅官方模块：可行**。模块清单编译进 bundle（注册表白名单 + dynamic import），无沙箱问题，无分发问题。这是方案 B 的范围。
- **第三方：代价高，建议暂缓**【推测】：需要 ①沙箱（iframe/worker 隔离，现有插件直接跑在主窗 React 树里，零隔离）；②权限清单与数据访问面收窄（`PluginDataAccess` 是雏形但目前只有 askAI/organizeMaterials 两个方法，离「读写模块数据」很远）；③审核与签名分发；④与桌面/移动「远程加载 web」的分发模型倒是兼容（都是运行时拉代码），但 CSP（tauri.conf.json 严格 CSP）会要求白名单机制。整体是一个 L-XL 的独立项目，且要先有方案 B 的模块契约作为地基。

#### e. 迁移成本（对现有用户/旧链接/旧数据）

- **旧链接：零成本**——本仓库对每条被合并的功能都保留了重定向（/inbox→/library、/memos→/library?view=memos、/stats|/review→/?view=、/lessons→/tasks/lessons），路由全部保留 + 未安装守卫即可，不需要任何 URL 变更【确认先例，推测沿用】。
- **旧数据：零迁移**——默认安装状态 = 全部已安装、存储位置 = 服务器，与现状逐字节一致。
- **唯一必做**：安装状态表上线时为存量用户回填「全装」默认值（或代码层把「无记录」视为全装，连回填都省了）【推测】。

### 2.4 硬伤清单（汇总）

1. **无通用用户设置表**——注册表落点必须新建（小工程，但是前置）。
2. **Next 静态路由不可运行时卸载**——只能「守卫 + 隐藏」，模块代码始终在 bundle 里（除非做 dynamic import 分包，能减体积但加复杂度）。
3. **跨存储联动打断事务/FK/JOIN/触发器**——必须接受软引用 + 最终一致，这是一致性模型降级，影响所有聚合视图。
4. **协作/分享/cron 提醒/服务端备份全部假设服务器存储**——本地模块必须显式放弃这些能力，产品上要讲清楚。
5. **全站无 IndexedDB**——本地存储层从零建（含迁移、容量管理、备份导出）。
6. **移动端 = 远程加载 web 沙盒**——「仅存本地」在手机上天然脆弱，必须配导出机制，否则是数据丢失陷阱。

---

## 3. 备选方案（保守 → 激进）

### 方案 A「功能开关」（Feature Toggles） — 规模 S

- **用户看到什么**：设置页新增「功能」分区，列出全部功能（资料库/笔记/画布/待办/图谱/收藏/标签…）带开关。关掉的功能从侧栏、命令面板、热键帮助、刘海快捷链里消失；直接访问旧 URL 显示「此功能已关闭，去设置开启」。
- **安装/卸载**：就是开关。数据永远保留在服务器，卸载无数据语义。
- **数据与联动**：完全不变——所有数据仍在 Supabase，联动代码一行不动。
- **优点**：最小可交付、完全可回退、零迁移、零数据风险；直接回应「功能不必都堆在左侧」的诉求；为后续方案 B 铺好「安装状态表 + 入口过滤」的地基。
- **缺点**：不满足「按需安装」的心智（没有市场/卡片感），完全不满足「数据存本地」。
- **风险**：低。唯一注意点是六个入口面（侧栏/命令面板/热键/桌面 deep link/刘海/移动抽屉）要过滤干净，漏一处就是 bug。
- **规模**：S（1 张新表 + 1 个设置分区 + 六处过滤 + 一个守卫组件）。

### 方案 B「官方模块注册表 + 数据位置选择」（Module Registry） — 规模 L（核心链路 M）

- **用户看到什么**：新增「模块」页（或在设置内）：每个功能是一张卡片——名称、图标、简介、安装/卸载按钮、存储位置选择器（☁️ 服务器：可同步可协作 / 💾 仅本机：隐私优先，附「导出备份」按钮）。安装后模块出现在入口（形态见 §4）；卸载默认保留数据、可重装恢复。
- **安装/卸载**：模块清单编译内置（官方模块白名单 + dynamic import 分包）；安装状态写新表 `user_module_settings`；卸载 = 入口消失 + 适配器下线 + 引用降级为「模块未安装」态。
- **数据与联动**：
  - 服务器模块 = 现状。
  - 本地模块 = IndexedDB 存储层（新建）+ 客户端写路径（复用离线队列模式）+ 显式导出备份；放弃协作/分享/cron 提醒。
  - 跨模块引用一律走 URN 软引用 + 实体解析适配器；聚合视图（搜索/工作台/收藏/垃圾箱）改为遍历已安装模块的适配器双源合并。
  - 核心模块（建议：笔记 + 任务）锁定服务器、不可卸载，外围模块可选本地，联动边只许「外围→核心」单向。
- **优点**：覆盖需求约 80%（按需安装 ✓、数据位置 ✓、真联动 ✓ 但跨存储联动降级为最终一致）；不动协作/权限主干；每一步可回退。
- **缺点**：工程量大（IndexedDB 层、适配器契约、全部聚合点改造）；「本地模块」能力残缺需要清晰的产品文案；一致性模型降级是长期心智负担。
- **风险**：中。最大风险是聚合点漏改导致本地数据「看不见」（搜索不到、统计漏计）；其次是移动端本地数据丢失舆情。
- **规模**：L；拆三步后第一步（注册表 + 模块页 + 全部模块默认服务器）只有 M。

### 方案 C「模块平台」（Module Platform） — 规模 XL

- **用户看到什么**：真正的模块市场（官方 + 经审核第三方），模块有自己的版本号、权限声明（「此模块可读取你的笔记」）、评分。
- **安装/卸载**：平台级契约：模块 = 声明式清单（路由段、表族/存储、适配器、事件订阅、UI 贡献点）+ 沙箱化代码包；安装 = 下载清单 + 迁移引导；卸载 = 数据导出向导 + 引用清理报告。
- **数据与联动**：统一实体模型（URN）+ 模块查询契约 + 扩充版事件总线 + 权限沙箱（iframe/worker + 能力白名单）；官方模块也逐步改写为平台公民。
- **优点**：终态最干净；第三方生态成为可能；新功能不再触碰核心代码。
- **缺点**：工程量是重写半个前端框架层；沙箱与 PluginDataAccess 收窄会限制模块能力（现有插件都是主窗直跑）；安全审核成本高；收益递延严重。
- **风险**：高。单人项目做平台容易陷入「平台建成、内容没有」。
- **规模**：XL。**建议：只做方案 B，把 C 的契约思想（URN、适配器、事件）以最小形态内建在 B 里，平台本身不做。**

### 方案 D「本地优先整体转向」（Local-First Rewrite） — 规模 XL，**明确否决**

把所有数据改为本地优先 + 双向同步引擎。与现有 RLS/原子 RPC/协作 ydoc/备份/cron 合同全面冲突，等于重写后端与协作层，且摧毁已交付的分享/协作能力。不满足「可回退」与「渐进」的任何要求，否决。

---

## 4. 「不放左侧列表」的替代形态（5 种）

> 前提【确认】：移动端无底部 tab 栏（抽屉复用侧栏 NavContent），桌面/移动都远程加载同一 web——**任何形态只需在 web 实现一次**。

### 4.1 首页模块墙（工作台卡片墙）
- **形态**：工作台 `/` 增加「模块」视图（DashboardHub 已有 tab 容器与 `?view=` 机制，加第四个 tab 即可），已装模块显示为大卡片（图标 + 名称 + 一句话状态，如「3 条待办今天到期」），未装模块显示为「可安装」灰卡。
- **利**：发现性最好；与「安装」心智天然契合（卡片 = 可点装的物件）；工作台本来就是聚合页；实现最省（复用 dashboard-hub）。
- **弊**：多一步跳转（首页→模块）；高频功能每次都要回首页。
- **手机端**：卡片单列流，天然适配。

### 4.2 顶部标签页（浏览器式）
- **形态**：把一级功能做成窗口顶部可钉选/可关闭的标签条，类似现有 `note-tabs-bar.tsx` 的 Chrome 式交互（仅桌面，`hidden md:flex`），用户钉住常用 3-5 个模块。
- **利**：切换最快；「钉选」就是轻量安装心智；有现成组件范式。
- **弊**：水平空间贵，装多了溢出；与笔记标签条并存会视觉打架；需要重新分配顶部空间。
- **手机端**：不适用顶部条，退化为顶栏下拉或抽屉内分组。

### 4.3 命令面板优先（⌘K 为主入口）
- **形态**：弱化固定导航，一切经 ⌘K：导航命令已有动态注册机制（commandRegistry），模块安装 = 注册一组命令，卸载 = 注销；搜索已跨实体。
- **利**：零 UI 占地；键盘用户效率最高；改造成本最低（机制全在，只需按安装态过滤 + 补「安装模块」命令）。
- **弊**：发现性最差，鼠标用户与新手不友好；单靠它不成立，需与 4.1 或 4.5 搭配。
- **手机端**：已有搜索按钮触发同一面板，体验一致；可作为移动端主入口之一。

### 4.4 图标网格 / Dock
- **形态**：macOS Dock / iOS 主屏式：一排（桌面底部或侧栏顶部）可排序、可固定的模块图标；未固定的模块收进「模块库」。长按/右键进模块设置。
- **利**：形态最自由、最契合「装了才有」的心智；视觉辨识度高。
- **弊**：需要全新外壳组件；与现有左侧栏并存期会双导航混乱（建议取代而非并存）；图标无文字对中文功能名不友好。
- **手机端**：天然映射为**底部 Dock**——恰好补上当前移动端没有持久 tab 栏的空缺，是各形态里移动端增益最大的。

### 4.5 可固定面板（VS Code 活动栏式）
- **形态**：保留左侧栏但收窄为图标活动栏，每个模块是可钉面板（点开出二级面板，如待办的清单树、笔记的树——这两个面板已存在）；未安装模块不在活动栏，模块页里安装后即钉上。
- **利**：改动最渐进，复用现有侧栏分组面板；保留用户肌肉记忆；折叠态（纯图标）已经是半成品。
- **弊**：仍是「左侧列表」，只是更瘦——如果 Kode 想彻底摆脱左栏则不满足。
- **手机端**：活动栏不适用，退化为现有抽屉（面板变成抽屉内折叠组，现状已如此）。

**形态建议**【推测】：方案 A 阶段不动侧栏（只过滤）；方案 B 落地时采用 **4.1 模块墙（安装/管理中枢）+ 4.3 命令面板（效率入口）+ 4.5 活动栏（桌面日常导航）**，移动端用 **4.4 底部 Dock（4-5 个固定位 + 更多页）**。

---

## 5. 推荐与渐进路线

**总推荐【推测】**：A → B1 → B2 → B3，C 暂缓，D 否决。每一步独立可交付、可回退；默认状态始终等于现状（全装 + 服务器存储），存量用户零感知。

### 第 1 步：功能开关（方案 A） — S，可回退
- **做什么**：新表 `user_module_settings`（或通用 user_preferences）；设置页「功能」分区；六处入口过滤（侧栏 `visibleNavItems`、命令面板 NAV_ITEMS 注册与六表搜索、`GOTO_ROUTES`、桌面 deep link、刘海 `NOTCH_QUICK_LINKS`、移动抽屉复用侧栏故免费）；模块页「未安装守卫」组件；无记录视为全装。
- **涉及文件面**：`supabase/migrations/095_*`（新表 + RLS + GRANT）、`components/layout/sidebar.tsx`、`components/command-palette.tsx`、`components/layout/global-hotkeys.tsx`、`desktop/src-tauri/src/main.rs`（deep link 降级文案）、`lib/desktop/notch.ts`、`app/(main)/settings/page.tsx`、新增 `components/modules/module-gate.tsx`、各模块页面包一层守卫。
- **风险**：低。漏过滤 = UI 不一致 bug，不丢数据。
- **回退**：删设置分区 + 过滤逻辑视为全通过即可。

### 第 2 步：模块注册表与「模块」页（方案 B 上半） — M，可回退
- **做什么**：把功能清单从散落硬编码（navItems / NAV_ITEMS / GOTO_ROUTES / NOTCH_QUICK_LINKS）收敛为单一 `lib/modules/registry.ts`（id、名称、图标、路由段、入口贡献、热键、搜索源、核心/外围标记）；各入口面改为消费注册表；「模块」页卡片 UI（安装/卸载，卸载 = 隐藏保留数据）；工作台加模块墙视图。
- **涉及文件面**：新增 `lib/modules/`、`app/(main)/modules/` 或设置内分区；§5 第 1 步的六处改为数据驱动；`dashboard-hub.tsx` 加第四 tab。
- **风险**：中。注册表收敛时容易漏掉某个硬编码入口（如 PAGE_SHORTCUTS 帮助文档）。
- **回退**：注册表保留「全量默认」配置即等价现状。

### 第 3 步：本地存储试点 —— 速记（方案 B 下半之一） — M-L，可回退
- **为什么选速记**：memos 无协作、无外键依赖、#tag 体系本就独立（memos.tags 数组与 tags 表不打通）、有成熟的「晋升为服务器实体」通道（convert_memo_to_note）——是联动面最小、最适合试点的模块【推测，基于确认事实】。
- **做什么**：引入 IndexedDB 层（Dexie）；memos 增加存储位置选项；本地 memos 的列表/搜索/删除走本地适配器；命令面板搜索、资料库视图做双源合并试点；导出备份按钮（JSON 下载）。
- **涉及文件面**：新增 `lib/local-db/`、`lib/memos/local-*`；`command-palette.tsx` 搜索双源化；`app/(main)/library` 速记视图适配器化；备份 schema 不动（本地数据不进云备份，只进导出文件）。
- **风险**：中。移动端 webview 数据驱逐 → 必须同步交付导出；双源搜索的排序/计数合并要定契约。
- **回退**：提供「本地 → 服务器迁移」一键操作后下线试点。

### 第 4 步：软引用与跨存储联动（方案 B 下半之二） — L，方向性决定
- **做什么**：URN 实体引用契约（`urn:organize:<module>:<id>` + 快照）；实体解析适配器（resolve/search/list）；聚合视图（工作台/收藏/垃圾箱/图谱）改为遍历已安装模块适配器；事件总线扩容；「本地 → 服务器晋升」通道泛化（照 convert_memo_to_note 模式）。
- **风险**：高。这是一致性模型降级的正式落地，需要充分的「不可用态」UI 规范。
- **前置拍板**：核心模块清单、联动方向约束（§2.3.b 之 3）。

### 第 5 步（可选远期）：第三方评估（方案 C 子集） — L
- 仅在 B 稳定后评估；沙箱与权限清单是独立大工程。

### 5.3 不可逆决定（动工前必须 Kode 拍板）

1. **本地模块是否永远放弃协作/分享/公开链接**——影响数据模型与权限文案，事后改口成本极高。
2. **卸载语义**：默认「保留数据、隐藏入口」还是允许「删数据」——涉及备份合同与垃圾箱语义。
3. **是否引入 IndexedDB 作为正式本地存储层**——一旦承载用户数据，驱逐/容量/导出的承诺就是长期的。
4. **URN 契约格式**——一旦进入笔记 content 与备份文件格式，几乎不可改。

### 5.4 需要 Kode 回答的关键问题（6 个）

1. 本地模块接受「永远私有、不可分享/协作」吗？（决定 §2.3.b 的权限边界）
2. 卸载模块时数据：保留隐藏 / 导出后删除 / 直接删除？（默认建议保留）
3. 哪些模块是「核心不可卸载」？（建议笔记 + 任务；工作台显然不可卸）
4. 本地数据在移动端被系统清除的风险，用「显式导出」对冲够吗，还是要自动备份到文件/iCloud？
5. 入口形态偏好：模块墙 + 命令面板 + 瘦侧栏活动栏（桌面）/ 底部 Dock（手机）这个组合 OK 吗？
6. 第一批做成「可卸载」的官方模块清单？（建议速记、画布、图谱先试点；稍后读/笔记/任务保持核心）

---

## 6. 确认 vs 推测 汇总

**【确认】（读代码核实，均附路径）**：§1 全部（侧栏/命令面板/热键/移动/桌面入口定义与行号；域-路由-表-API 映射；跨域联动机制；存储位置与备份/离线/协作合同）；§2.2 各表中的现状列；硬伤 1/2/4/5/6 的事实部分；方案 A/B 中引用的现有机制（commandRegistry 动态注册、convert RPC、URN 先例、missing 装饰、重定向先例等）。

**【推测】（设计判断）**：三档可行性结论本身；模块划分（核心/外围）与联动方向约束；URN + 适配器 + 事件投影的方案设计；各方案规模（S/M/L）与路线排期；第三方沙箱代价评估；形态建议组合；「安装心智契合度」等产品判断；IndexedDB（Dexie）选型。

**方法学备注**：本报告为只读研究，未运行测试、未启动服务；所有「行号」来自 2026-10-31 当日 master 工作区。迁移盘点到 094（note_groups），AGENTS.md 自述停在 087，以代码为准。
