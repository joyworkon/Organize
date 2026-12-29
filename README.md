# Cairn

跨平台的「稍后读 + 笔记」工具（Notion + Cubox 混合形态）：保存网页链接后自动抓取正文进入阅读库（未读 / 在读 / 已读），并可在 Notion 风格的富文本编辑器中做笔记、复盘与知识管理。

## 核心功能

- **稍后读**支持粘贴和批量导入网页、公众号图文、小红书及 X 公开帖子。保存后能查看结果、补全正文、浏览和备份配图。详见[链接收录与画布整理](docs/link-import-and-canvas.md)。
- **构思画布**支持从资料库添加引用、用大纲生成分支图、批量整理便签和导出整图。详见[画布使用说明](docs/idea-canvas-usage.md)。
- **笔记**：Notion 风格编辑器——斜杠菜单、BubbleMenu、标注 / 公式 / 列布局 / 表格样式 / 可调图片 / 附件块；页面层级、图标封面、评论、建议、历史版本、块级跨笔记移动；Chrome 式标签页
- **任务与复盘**：待办工作台（任务 / 日历 / 倒数日 / 经验）、清单与依赖、到期提醒（Web Push）、任务完成自动进入复盘
- **知识组织**：标签（笔记 / 文章 / 任务 / 经验四处打通）、反向链接、图谱、收藏夹、全文搜索
- **多端与生态**：移动端（Capacitor，系统分享直达保存）、桌面端（Tauri，macOS 开发版可用：托盘常驻 + 全局快捷键快速保存）、插件系统（AI 摘要 / 标签推荐）
- **离线**：Service Worker 页面缓存 + 笔记 / 任务离线队列，联网自动回放

## 技术栈

pnpm@9.10.0 + Turborepo monorepo；`apps/web` 为 Next.js 15（App Router）+ React 18 + TypeScript + TipTap；后端 Supabase（Postgres + Auth + Storage，全表 RLS）。

```
apps/web            # Web 主应用
apps/collab-server  # 笔记实时协作服务（Hocuspocus + Yjs）
packages/shared     # 跨包共享 TS 类型
packages/plugin-sdk # 插件 SDK（definePlugin / 扩展点）
packages/plugins/*  # 内置插件（ai-summary、tag-suggest）
desktop/            # Tauri 桌面端（macOS 开发版：远程壳加载 apps/web，托盘常驻）
mobile/             # Capacitor 移动端
supabase/           # 数据库迁移、测试与本地配置
```

## 快速开始

要求 Node 22 LTS（engines >= 22.12.0，见 .nvmrc），包管理统一用 pnpm 9.10.0（勿用 npm / yarn）。

```bash
pnpm install
```

开发有两种后端模式：

- **mock 后端模式（推荐起步，无需 Docker）**：`apps/web/.env.local` 设 `NEXT_PUBLIC_MOCK_BACKEND=true` 即可用内存假数据驱动完整 UI——保存文章（样例正文）、笔记历史版本、块评论 / 建议、标签等链路均可离线开发。详见 `AGENTS.md` 的「mock 后端模式」一节。
- **真实 Supabase 本地后端**：

  ```bash
  supabase start           # 需 Docker；拉起 Postgres / Auth / Storage / Studio
  supabase migration up --local   # 已有数据请先备份，仅升级本地库
  supabase status -o json  # 取 API URL 与 JWT 格式 anon key 填入 .env.local
  ```

  `@supabase/ssr@0.5.2` 只认 JWT 格式 anon key（`eyJ...`），不支持 `sb_publishable_` 新格式。

## 在 Mac 上日常使用

配置好真实 Supabase 后双击根目录的 `start.command`。它会检查本机服务，自动打开浏览器。首次使用或代码、依赖、配置更新后需要等待一次编译，此后直接使用上次构建。修改代码需要热更新时用开发模式。

也可以在根目录运行以下任一命令。

| 命令 | 适用场景 |
|---|---|
| `pnpm local` | 日常阅读、编辑。使用已配置的后端，默认打开地址为 `http://localhost:3000` |
| `pnpm local:collab` | 本机 Supabase 上用两个账号联调。一起启动网页和仅在本机监听的 WebSocket 服务，端口 1420 |
| `pnpm dev` | 只启动网页开发服务，支持热更新和 mock 数据，默认 Turbopack |
| `pnpm dev:collab` | 网页热更新和本机协作联调，需要真实本地 Supabase |
| `pnpm --filter @organize/web dev:webpack` | 使用 Webpack 对照排查开发环境问题 |

命令行也可执行 `./start.command --collab`，由脚本检查 Docker 并打开浏览器。切换模式前先关闭上一进程。真正跨设备协作需要配置可达的 WSS 服务并重新构建网页，详见[性能实测与协作上线检查](docs/content-open-performance.md)。

## 常用命令

```bash
pnpm dev                          # 网页开发
pnpm dev:collab                   # 网页开发与本地协作服务
pnpm build                        # 构建
pnpm --filter @organize/web dev   # 只启动 web 子包
pnpm --filter @organize/desktop dev # Tauri 会自行启动网页开发服务，先停掉单独启动的网页
cd apps/web && npx tsc --noEmit   # 类型检查（改动后验证）
cd apps/web && npx vitest run     # 单元测试
```

CI（`.github/workflows/ci.yml`）在每个 PR 上自动跑 `tsc --noEmit` + `vitest run`。`master` 为受保护分支，改动一律走特性分支 + PR（squash 合并），详见 `AGENTS.md` 的协作规范。

## 文档

面向协作 / Agent 的架构说明、约定与陷阱集中在 [AGENTS.md](./AGENTS.md)（架构分层、mock 模式覆盖范围、关键约定与常见坑）。
