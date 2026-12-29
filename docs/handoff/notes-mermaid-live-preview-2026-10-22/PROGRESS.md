# 进度

- 状态：**已完成并合并**（PR #512 squash → master `d282c8b`，CI 五项全绿，分支已删，本地已回 master 同步）
- 基线 master：`f35f7d6725622af264ff8985821bb0e9481f1ba8`（PR #511）
- 分支：`feat/notes-mermaid-live-preview`（已合并删除；单提交 `db3eac7`）
- 规划：Organize 接力看护；笔记轮次；对齐 #503 公式体验做 Mermaid 实时预览

## 时间线（Asia/Shanghai）
- 2026-10-22 05:41：calendar-allday-drag-create 已合 #511；Codex 约 06:03 才恢复，本新任务派 ZCode GLM-5.3
- 2026-10-22 05:42：ZCode 启动，PID `45753`，日志 `/tmp/zcode-notes-mermaid-live-preview.log`
- 2026-10-22 05:50：读完 TASK / AGENTS / DESIGN / ui-change-guide / mermaid-node / math 三件套 / e2e 公式 spec；建分支；开始实现

## 当前 Agent
- 模型：ZCode GLM-5.3（`--mode yolo`）
- PID：`45753`
- 日志：`/tmp/zcode-notes-mermaid-live-preview.log`

## 清单
- [x] 阅读与基线同步
- [x] `mermaid-render.ts`：loadMermaid + `renderMermaidPreview(code) → {svg,error}`（每次渲染新 id；initialize 加 `suppressErrorRendering`）
- [x] `use-mermaid-preview.ts`：debounce / 过期结果丢弃 / keepLastSvg / enabled 复位
- [x] `mermaid-editor-dialog.tsx`：共享 Dialog/Button；`showMermaidEditor` 事件 + bookmark/range 映射（照 math）；源码|预览双栏（≥768 并排）
- [x] `mermaid-toolbar.tsx` + `mermaid-actions.ts`：编辑 / 复制源码 / 删除；`editMermaidAt` / `editSelectedMermaid` / `deleteSelectedMermaid` / `copyMermaidSource`
- [x] `mermaid-node.tsx` 瘦身：块条「编辑源码（可编辑）/ 复制源码（始终）」改共享 Button、预览区可聚焦 + 双击编辑、选中挂浮动工具栏、Node 加 Enter / Mod-e（priority 200）
- [x] `tiptap-editor.tsx` 挂 `MermaidEditorDialog`；`block-interaction` 把 mermaid 加进文字气泡排除集
- [x] `globals.css`：mermaid 段重写（块条/预览焦点环/对话框双栏/错误细节）；浮动工具栏与 `.organize-math-toolbar` 共用规则（逗号选择器）；`.organize-mermaid-warn` 改用 `--warning`；旧 `.mermaid-editor-dialog textarea` 规则删除
- [x] 单测：`mermaid-render.test.ts`（7）、`use-mermaid-preview.test.tsx`（5）、`extensions/mermaid-editing.test.tsx`（4：实时预览/错误保留上图/取消/⌘Enter+IME/undo/无变化不进历史；工具栏复制 toast/删除撤销/气泡抑制/Esc 回焦；只读仅复制 + 收权关窗拒写；预览 Enter/Mod-e/双击 + 编辑器 keymap + 协作插入后映射 + 被删不写回）
- [x] e2e：`e2e/notes-mermaid-diagram.spec.ts`（390/1440 主流程 + 暗色；斜杠插入后编辑保存）
- [x] 本地 e2e 跑通（mermaid 3 + math 回归 6 + a11y 3）
- [x] PR #512 → CI 五项全绿 → squash 合并（master `d282c8b`）→ 删分支 → 回 master 同步

## 验证记录
- `npx tsc --noEmit` ✅（exit 0）
- `npx next lint --max-warnings 0` ✅（No ESLint warnings or errors）
- `npx vitest run` ✅ 3567 用例通过（含新增 16 个：render 7 / hook 5 / 集成 4）
- e2e（本地 mock production build + `next start` 3100）：`notes-mermaid-diagram` 3 条 ✅、回归 `notes-math-equation` 6 条 ✅、`a11y-button-names` 3 条 ✅；截图（1440 浅/暗、390）经视觉检查布局无重叠裁切
- CI（PR #512）：verify / db-test / e2e-test / sw-e2e / collab-e2e 五项全绿 ✅ → squash 合并 → 删分支 → master `d282c8b`

## 设计决策
- 对话框通信沿用公式模式：`showMermaidEditor(editor, {code, range, onSave})` → `editor.view.dom` CustomEvent → 顶层 `MermaidEditorDialog`；保存前 range 经 transaction mapping，被删则放弃写回；只读/权限收回时关窗不写。
- 预览渲染 id 每次新生成：`mermaid.render` 开头 `removeExistingElements(#id)` 会把同 id 的已挂载 svg 从 DOM 删掉；对话框失败时需保留上次成功 svg，所以不能复用 id。
- 块预览区不做 mousedown preventDefault（节点 draggable，preventDefault 会阻止原生拖拽；PM mouseup 自己 focus 编辑器并 NodeSelection）。
- Mermaid Node 加 `priority: 200` 让 Enter / Mod-e 在 NodeSelection 时先于其它扩展；Paragraph 1000 仍是 schema 默认块。
- 不动 math-toolbar（#503）；工具栏定位逻辑在 mermaid-toolbar 内自持（与 image / code / math 三个 portal 工具栏同一做法）。

## e2e 才暴露的两个坑（单测 jsdom 过不代表浏览器过）
1. **工具栏锚点是父元素时首帧量不到位置**：块在文档首位 → 加载即 NodeSelection → `selected=true` 和包裹层同一次 commit 挂载；子组件 `useLayoutEffect` 先于父元素 ref 赋值执行，`anchor.current` 为 null → 提前 return、没注册 ResizeObserver → 工具栏永远 `visibility:hidden`（DOM 里有，`getByRole` 找不到）。公式没事是因为锚点是排在工具栏前面的兄弟 span。修法：包裹层用回调 ref 存进 state，`selected && wrapper` 才渲染工具栏，工具栏直接收元素。单测补了 `style.visibility === "visible"` + top/left 断言钉住。
2. **可拖拽节点在 Chrome 收不到 click/dblclick**：PM 对 `draggable` 节点在 mousedown 给 DOM 加 `draggable` 属性、mouseup 移除，Chrome 因此不合成 click/dblclick（事件日志只有 mousedown/mouseup/focusin）。React `onDoubleClick` 在真浏览器完全不触发。改用扩展 `addProseMirrorPlugins` 的 `handleDoubleClickOn`（PM 基于 mousedown 计时自己判定双击，`direct && node.type.name === "mermaid"`）。单测通过 `editor.view.someProp("handleDoubleClickOn", …)` 直接调用。
