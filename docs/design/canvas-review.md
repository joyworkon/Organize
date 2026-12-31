# 构思画布体验复查

从资料库收下一段文字、把大纲生成分支图，再把结果分享给别人，是这轮复查的三条主线。下图是用「导出整图」实际下载的 PNG。示例中的「下午」是连线标签。

![城市漫游计划的整图导出](./screenshots/canvas/city-walk.png)

## 同一份大纲，改动前后

两组对照都在 1440 × 900 的浏览器窗口内拍摄。基线为 `e895e5b`。打开新画布，点「批量便签」和「填入示例」，就能用同一份「周末旅行」大纲复现。

| 操作 | 改动前 | 改动后 |
| --- | --- | --- |
| 确认导入 | [![原有大纲输入框](./screenshots/canvas/import-before.png)](./screenshots/canvas/import-before.png) | [![大纲和布局预览并排](./screenshots/canvas/import.png)](./screenshots/canvas/import.png) |
| 选中第一条线并写入「出行」 | [![原有连线和工具条](./screenshots/canvas/connector-before.png)](./screenshots/canvas/connector-before.png) | [![平滑分支、连接标签与线型工具](./screenshots/canvas/connector.png)](./screenshots/canvas/connector.png) |

**导入时先看结构。** 原来只能核对总数，缩进有误很难发现。现在可以边改大纲边看分支，也可以切换到便签网格。小图与生成结果共用分支布局和配色。小图只显示文字开头，实际生成时用完整文字测量高度。生成整批内容后可一步撤销。

**让人能顺着线读图。** 便签底色盖住网点，同一分支用同一组颜色。箭头和卡片边缘留出空隙，线型按钮直接展示当前路径、箭头和虚实。旧画布未指定路径时使用平滑曲线。选中线条后可以切回直线，或改为圆角折线。

**避免遮挡和误点。** 长标签会换行，避开沿途的自由元素和已放好的标签。实测发现短线标签有时会被选中便签的连接点截获，现在连接点会自动避开标签。鼠标双击和键盘重复按 Enter 都能重新编辑。缩放元素时，尺寸显示在选框下方，工具面板暂时淡出。

## 大纲变长时，给支线留出空间

同一个「城市漫游手册」包含 21 张便签和 20 条线。在 1440 × 900 窗口内，所有分支排在主题右侧时，预览要缩到 45% 才能看到全图。将完整的一级分支放到主题两侧后，同样的预览窗口能显示到 82%。输入顺序从左侧上方向下，再到右侧上方向下。

双侧布局只在新建单主题分支图时按结构启用。短清单、多个根主题或大部分内容集中在同一分支时保持单侧。已有文档的便签位置不变。

![21 张便签的左右分支，箭头从中心主题向外](./screenshots/canvas/balanced-tree.png)

## 从资料到页面

| 在资料库选择落点 | 在画布设置行动按钮 |
| --- | --- |
| [![页面卡片与自由便签](./screenshots/canvas/library.png)](./screenshots/canvas/library.png) | [![行动按钮对齐、背景色和圆角](./screenshots/canvas/button.png)](./screenshots/canvas/button.png) |

- **资料卡片**保留来源与快照。标题和速记首行相同时，画布上只显示一次。用资料新建页面时，第一项直接显示这条资料。
- **行动按钮**可调主次、对齐、背景和圆角。点击编辑中的按钮选中它，预览时才打开有效的网页链接。
- **画布列表和小地图**保留内容配色与连线关系。进入纯便签画布预览时，用可用宽度显示整图。按 Esc 退出会回到原来的编辑位置和缩放比例。

![深色主题中的城市漫游计划](./screenshots/canvas/preview-dark.png)

## 手机上接着整理

手机上可以从资料库添加摘录、写便签、浏览全文和连线。点选两张便签建立连接后，工具条分两行显示线型、标签和色板。移动、缩放元素和页面排版仍留在桌面。

<img src="./screenshots/canvas/mobile.png" width="280" alt="手机空画布的两个起步操作"> <img src="./screenshots/canvas/connector-mobile.png" width="280" alt="手机上设置双向虚线与标签">

## 复查范围与边界

- 在本地生产构建和模拟后端上检查亮色、深色、窄屏、键盘与触控。手机截图使用浏览器模拟尺寸。Chromium、Firefox、WebKit 都走过大纲导入、选中卡片、写连线标签、预览和下载整图的流程。
- 连接线使用可选路径字段，旧文档照常打开。自动保存、冲突处理和来源权限沿用原有机制。整图导出会为标签和绕行路径留白，单页导出仍以页面边界裁切。
- 可按[画布使用说明](../idea-canvas-usage.md)与[链接收录步骤](../link-import-and-canvas.md)复查其他操作。自动化用例见[批量导入与导出](../../apps/web/e2e/canvas-collect-outline.spec.ts)、[连线交互](../../apps/web/e2e/canvas-connectors.spec.ts)和[页面插入](../../apps/web/e2e/canvas-insert.spec.ts)。

设计参考包括 [Milanote 的项目起步与模板预览](https://help.milanote.com/en/articles/112349-creating-your-first-project) 和 [Miro 的连线路径与箭头选项](https://help.miro.com/hc/en-us/articles/360017730733-Connection-lines)。工具和面板沿用项目的[中性界面规范](../../DESIGN.md)，颜色优先用于表达内容关系。
