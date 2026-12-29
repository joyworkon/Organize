# Organize 功能模块化研究

研究日期：2026-10-31。对象：Kode 的个人知识／任务工作台，当前界面品牌为 Cairn。

## 一页结论

**建议采用 D：以笔记为默认入口，以功能注册表组织能力，以引用卡片／轻量视图承载模块，复杂操作打开原工作区。** 不建议把日历、画布、资料库的全部状态搬进笔记 JSON，也不建议直接把当前无限画布改成整个产品的底座。

1. **设想可行，但要先分清四件事。**「启用一种能力」「在笔记中插入一个实例」「把实例固定为常用入口」「拥有该实例数据的访问权」是不同操作。建议插入成功后记录个人发现／启用偏好；删除卡片只移除呈现，默认不删除任务、数据库或画布本体，也不撤销别人的权限。
2. **当前已经有模块化基础。** 笔记有任务块、同步块、数据库块、页面链接等；任务和日历使用同一任务领域；资料库已融合阅读、速记、文件、集合；工作台已融合今天、回顾、统计。把这些能力重新组织，主要是产品入口与视图组合的变化，不必先重建全部后端。
3. **当前没有一个完整的模块平台。** 侧栏、命令面板、热键、手机路由判定各自定义入口；现有命令注册表与插件机制可复用，但尚未统一模块生命周期、实例、依赖、权限、备份与离线。隐藏左侧一行，也不会自动停止后台查询或同步。
4. **不要把已有联动说得过强。** 当前画布导入阅读资料／速记是可编辑快照；未发现笔记内嵌构思画布的专用节点，或笔记与画布双向实时引用。外部 URL 嵌入不是内部实体嵌入；知识图谱也不是覆盖全部领域的统一关系图。
5. **适合直接进入笔记：** 单条任务、已有任务列表、同步内容、数据库及其链接视图、页面链接、资料摘录。**适合先做卡片入口／小视图，再打开完整工作区：** 日历、画布、全资料库、回顾统计、知识图谱。数据库本身已有块实现，反而不是目前必须独立一页的功能。
6. **推荐先交付一个可回退的小闭环：** opt-in「笔记优先」导航 + 统一功能目录 + 复用现有任务块的插入入口 + 打开原任务／日历工作区。第一版不引入全新通用节点类型，不改业务表和保存 RPC；验证用户是否真的愿意从笔记启动任务，再扩展可复用的查询视图和实体引用卡。
7. **最大风险是合同，不是卡片 UI。** 必须保留笔记 revision／mutation 幂等与任务原子保存、角色分权、ydoc 与 JSON 的实际持久化顺序、同步块自身 revision、画布 CAS，以及离线队列和备份 ID 重映射。模块开关不能变成授权开关；共享一张笔记也不能顺带公开其引用的所有资源。
8. **优先让 Kode 决定：**「默认只有笔记」适用于新用户还是也迁移老用户；模块启用属于个人还是协作空间；插入的是新建数据还是已有数据的视图；删除／分享／复制卡片如何影响源数据。其余界面位置先用可撤回偏好验证。

以上第 2–4 点是静态读码结论，第 1、5–8 点包含架构判断与产品建议；本报告后文逐项给证据与边界。规模估计为 S／M／L 相对量级，不是工期承诺。

## 1. 范围、证据与工作区状态

- 仓库：`/Users/k/Documents/ZCode/Organize`；读取时分支为 `master`；HEAD 为 `2f9d0b197d12adda157e0917ac5fc07c9498722d`。本轮按用户要求**没有切分支、pull、提交、开 PR、改源码或启停开发服务器**，所以结论对应当前本地快照，不声称等于远端最新或线上部署状态。
- 开始时工作区已有大量 `docs/handoff/` 下修改与未跟踪文件，目标目录已有 `PROMPT.md`。它们不是本轮产物，均保留。本轮唯一新建文件是本报告。
- 使用 `research` 技能，以仓库源码、SQL 迁移及测试源码为主要证据；后台研究只读回传结果，由主 Agent 统一落盘。没有联网引入竞品材料，没有读取业务数据或凭据。
- 标记约定：**【确认】**＝当前源码直接支持；**【推断】**＝基于代码的可行性／风险判断；**【建议】**＝尚未实现的产品或架构方案；**【未验证】**＝没有运行或不能从源码确定。
- 未运行应用、单元／E2E／类型检查、SQL 或原生壳。阅读测试只能说明已有预期，不构成本次测试通过。线上迁移应用情况、实际权限配置、性能和用户接受度均未验证。
- 未发现可用的五小时／周额度查询工具，两个额度窗口的剩余百分比均未知，不能保证在 3% 精确触发。本报告分阶段保存；用户限定只能创建此文件，因此不另建交接或提示词文件。

## 2. 当前入口如何生成

### 2.1 实际导航与旧说明的差异

**【确认】** `apps/web/components/layout/sidebar.tsx:74` 的静态一级数组为：工作台 `/`、资料库 `/library`、笔记 `/notes`、构思画布 `/canvas`、待办 `/tasks`、垃圾箱 `/trash`、设置 `/settings`。`visibleNavItems` 在资料库之后插入常驻收藏夹 `/favorites`，再按探测结果插入「与我共享」`/shared` 和「协作空间」`/spaces`。侧栏还有笔记树／分组、资料标签、任务范围和清单子树，不只是几条链接。

当前**没有一级「数据库」或「日历」**。日历是待办工作区 tab；数据库由编辑器节点承载。回顾／统计在工作台，速记在资料库，图谱从笔记更多菜单／命令面板进入，插件从设置／命令面板进入。根 `AGENTS.md` 的旧导航清单与部分设计文档不是现状的最终事实源；例如笔记标签条如今仅在笔记详情显示，收藏夹实际是文章／笔记／任务的收藏列表，不能据设计文字推断已有文件夹层级。

### 2.2 入口责任分布

| 入口／表面 | 当前来源与职责 | 模块化时必须处理的耦合 |
|---|---|---|
| 全局 Web 壳 | `apps/web/app/(main)/layout.tsx`：挂 Sidebar、MobileNavigation、CommandPalette、GlobalHotkeys、NoteTabsBar、QuickAdd、PluginBootstrap 和桌面／手机桥 | 这是装配点，不是模块注册表；有的服务需要跨页面常驻，不能随可见菜单卸载 |
| 左侧栏与手机抽屉 | `components/layout/sidebar.tsx:74,167,455,818`：同一个导航内容渲染桌面与 Dialog 抽屉；笔记树在 `sidebar-note-tree.tsx` | 可以共用一次过滤结果；必须保留树、分组、清单、标签与失败重试，不能只过滤静态数组 |
| 命令面板 | `components/command-palette.tsx:88,313`：自带 `NAV_ITEMS`，注册到 `lib/commands/registry.ts`；全文／多域搜索另有固定分支 | registry 已有，但导航元数据仍重复。搜索结果类型是 reading/note/task/lesson/tag/memo，未覆盖所有画布／集合／数据库实体 |
| 全局热键 | `components/layout/global-hotkeys.tsx:22` 的 `GOTO_ROUTES`；`lib/hooks/use-hotkey.ts` 负责输入与弹层让位 | 热键不能因入口隐藏而失效；显示的快捷键提示与真正绑定须同源 |
| 手机顶部与返回位置 | `components/layout/mobile-navigation.tsx`、`lib/navigation/mobile.ts` | 顶部菜单／搜索／上下文创建；不是常驻五功能底栏。记住集合页 query，详情返回原筛选；日历创建走专门事件 |
| 笔记标签页 | `components/notes/note-tabs-bar.tsx:23`、`lib/notes/open-tabs-store.ts`、`note-tabs-owner-bridge.tsx` | 现为 noteId 专用、按账户隔离的最近／打开页缓存；扩为跨实体标签需要新目标类型与迁移，不是改标题即可 |
| 待办内部导航 | `components/tasks/task-workspace-tabs.tsx`、`task-sidebar.tsx`、`task-navigation-menu.tsx`；`app/(main)/tasks/layout.tsx` | 任务／日历／倒数日／复盘／搜索共享工作区；scope/list/task query 是已有合同 |
| 工作台视图 | `components/dashboard/dashboard-hub.tsx`：today/review/stats；`app/(main)/page.tsx` 装配 | 有账户边界；切 tab 时 Today 隐藏但仍挂载，不能把“看不见”视为不工作 |
| 资料库视图 | `app/(main)/library/page.tsx:24`：all/reading/memos/files/collections | 捕捉器、导入器和查询参数共用；集合详情用 `?view=collections&collection=<id>`，非独立路由 |
| Tauri 主窗／托盘 | `desktop/src-tauri/tauri.conf.json`、`src/main.rs:37,166`；`components/desktop/navigate-bridge.tsx` | 远程 Web 主窗复用侧栏；原生托盘另有「打开速记」→`/memos`，有等待就绪／确认的 navigate 通道，不能只改 Web 菜单 |
| 原生深链与刘海小窗 | `desktop/src-tauri/src/main.rs` 的 `deep_link_path`；`notch.rs`；`app/desktop/notch/page.tsx`、`lib/desktop/notch.ts` | `organize://note/<id>`、`organize://task/<id>`；刘海是独立路由／窗口，另有路径白名单及 notes/tasks/memos 事件协议，不由主侧栏驱动 |
| 移动原生壳／系统分享 | `mobile/capacitor.config.ts`、`mobile/android/app/src/main/java/com/organize/app/MainActivity.java`、`components/mobile/share-bridge.tsx` | 同样远程加载 Web；Android 系统分享预填 QuickAdd。仅改侧栏不能控制这些捕捉入口；iOS 全套行为未做运行验证 |
| 根级常驻桥与鉴权 | `app/layout.tsx`、`middleware.ts` | 导航／通知／memo 离线重放／SW 在根级；middleware 认证与 API/RLS 授权必须独立于个人模块偏好 |

本节表格中的 `components/`、`lib/`、`app/` 相对 `apps/web/`；原生路径另行注明。

### 2.3 必须兼容的旧入口

**【确认】** `/inbox` → `/library`；`/memos` → `/library?view=memos` 并透传原 query；`/review` → `/?view=review`；`/stats` → `/?view=stats`；`/lessons` → `/tasks/lessons`。`/lessons/[id]` 仍是有效详情页，不能整段重定向丢失 ID。见各 `apps/web/app/(main)/.../page.tsx`。

**【建议】** 新导航只改变“从哪里找到能力”，保留所有 URL、query、通知和原生深链。访问隐藏模块的旧链接应正常打开资源并提供固定入口，不应跳空白页或要求先安装模块。暂不新增“用户没启用，所以 403”的假权限语义。

