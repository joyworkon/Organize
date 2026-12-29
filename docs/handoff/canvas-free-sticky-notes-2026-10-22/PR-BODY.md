## 概要

构思画布新增「自由放置 → 便签」：点击后在当前可用视口中心创建黄色底、8px 圆角、220px 宽的空正文便签，并自动选中进入编辑；一次撤销即可移除整张便签。

```diff
 自由放置
   自由文本 / 自由图片
+  便签（黄色圆角、立即输入）
 自由文本属性
   文字色
+  背景（默认 / 灰 / 蓝 / 绿 / 黄 / 红 / 紫）
```

任意已有自由文本都能通过右侧「背景」色板改色；选「默认」清除色底，圆角继续保留。复用现有自由文本结构、共享 Button、StickyNote 图标和明暗主题色板；预览、只读和手机预览沿用现有隐藏入口规则。同步更新使用说明。

## 验证证据

- **改前：** 自由文本能渲染背景，但属性栏没有设置入口，也没有一键便签按钮。
- **改后：** 新增命令与组件测试验证背景、焦点、一次撤销/重做和样式保留；便签 E2E 3/3 通过（键盘创建、预览/手机隐藏、浅/暗改色清除、自动保存），30 项既有画布 E2E 通过（自由文本、缩放、连接线、移入区块、预览）。浅暗截图已在本地查看。
- `pnpm --filter @organize/web exec tsc --noEmit`：通过。
- `pnpm --filter @organize/web exec next lint --dir lib --dir components --dir app --max-warnings 0`：零警告。
- `pnpm --filter @organize/web test`：415 文件通过、1 文件既有跳过；3519 项通过、2 项既有环境跳过。
- `NEXT_PUBLIC_MOCK_BACKEND=true ORGANIZE_E2E=true pnpm --filter @organize/web build`：通过。
- 浏览器验证为 Chromium + mock 后端；未实测手机硬件。verify、db-test、e2e-test、sw-e2e、collab-e2e 五项已全部通过。collab-e2e 首轮既有笔记反链 Ctrl/Meta 点击导航用例失败，同一提交单独重跑完整 job 后通过；未改代码或跳过用例。

## 合并影响

**可回退性：** 双向门，可回退此提交。没有依赖、迁移或文档结构版本变化，色底仍由原有自由文本样式承载。

**影响范围：** 构思画布添加面板与自由文本属性栏。
