# 任务：笔记同步区块——解除同步 + 复制引用

方向：笔记编辑体验（2026-10-19 起：功能 / 界面统一 / 用户体验；重点 笔记 / 画布 / 日历）。
上一任务：日历日/周重叠定时块折叠 +N（PR #514 → master `f0f2bdf`）。本轮轮到**笔记**。

## 现状问题（已查代码，执行者须复核）
- 斜杠可插入「同步区块」（`block-commands.ts` → `createSyncedBlockAt` 先 POST `/api/synced-blocks` 再写入带 `syncedId` 的节点），块顶栏已有加载/保存/冲突状态（`extensions/synced-block.tsx` 的 `.organize-synced-toolbar`）。
- **没有「解除同步」**：用户无法把同步区块拆成普通正文块；块操作菜单把 `syncedBlock` 当结构化块，不能直接「转换成」普通段落（`TEXT_TRANSFORMABLE_TYPES` 不含它）。唯一出路是手动复制内部文字再删块，容易丢格式与嵌套。
- **没有可发现的「复制引用」**：⌘D /「创建副本」虽因 `stripBlockIds` 只清 `id`、会保留 `syncedId`，从而在本页再插一个引用，但：
  - 文案仍是「创建副本」，用户以为是独立拷贝；
  - 跨笔记复用同一同步源没有剪贴板/粘贴约定；
  - 工具栏上没有显式「复制引用」入口。
- 已有 e2e `synced-block.spec.ts` 覆盖同步/冲突/离线；本任务须兼容，勿破坏选择器与协作路径。

## 目标行为
A. **解除同步（unlink）**
   - 入口：同步块顶栏按钮「解除同步」+ 块操作菜单（选中/打开菜单时）同名动作。只读 / `!editor.isEditable` 隐藏或禁用。
   - 行为：把当前 `syncedBlock` 节点**就地拆成其内部 content 的顶层兄弟块**（unwrap）；内容、嵌套结构、子块 blockId 尽量保留；**不** DELETE 服务端 `synced_blocks` 行（其它笔记/本页其它引用可能仍在用）。
   - 一次编辑器事务，⌘Z 可整块撤销回同步容器。
   - 解除后该位置不再显示同步工具栏/状态。

B. **复制引用（copy reference）**
   - 入口：顶栏「复制引用」；可编辑与只读均可（只读也应能复制引用以便粘到自己可写的笔记）。
   - 行为：把可粘贴载荷写入剪贴板。建议：
     1. `text/plain`：可读提示或短 token（如含 syncedId 的约定文本）；
     2. 自定义或 HTML/应用片段：粘贴到**可编辑笔记空白段落**时，插入 `{ type: "syncedBlock", attrs: { syncedId, hydrated: true }, content: [...] }`——**不**再 POST 新建服务端记录；NodeView 用现有 fetch 拉内容。
   - 若剪贴板 API 失败：toast 错误，不静默。
   - 成功 toast：「已复制同步引用，粘贴到笔记可插入同一同步区块」。
   - 本页「创建副本」(⌘D) 对同步块：保持保留 `syncedId` 的现行为，但块菜单文案改为「插入引用副本」或等价（仅当 target 为 syncedBlock 时），避免误导。

C. **粘贴插入引用**
   - 在可编辑笔记中粘贴上述引用：空白段落替换为同步块；非空/选区/代码/公式/只读等守卫对齐既有粘贴习惯（可参考 `paste-url-embed` 的空白段守卫思路，但载荷是同步引用而非 URL）。
   - `syncedId` 为空或非法：不插入同步块，降级为普通粘贴或 toast。
   - 不改 `/api/synced-blocks` 契约；不新增强依赖。

D. **不要做**
   - 不重做 Mermaid(#512)/公式(#503)/[[ 链接(#506)/粘贴 URL(#509)/日历(#514)/画布形状(#513)。
   - 不改 blockId 生成策略、笔记 document JSON schema 字段名、revision / 保存队列 / 角色 RPC / ydoc 读写顺序。
   - 不在编辑器/画布祖先加 `transform`/`contain`。
   - 解除同步时不级联删除服务端记录；不做「全局查找所有引用」面板（可留后续）。

## 涉及文件（预估）
- `apps/web/components/editor/extensions/synced-block.tsx`（顶栏按钮）
- 新增或抽 `apps/web/components/editor/extensions/synced-block-actions.ts`（unlink / buildClipboard / insertReference 纯函数，便于单测）
- `apps/web/components/editor/extensions/synced-block-client.ts`（可选：`insertSyncedReferenceAt(editor, syncedId, pos?)`）
- `apps/web/components/editor/block-action-menu.tsx`（菜单项 + 同步块「创建副本」文案）
- `apps/web/components/editor/tiptap-editor.tsx`（粘贴守卫接线，若需要）
- `apps/web/app/globals.css`（仅扩展现有 `.organize-synced-*` token/间距）
- 单测：unlink unwrap 与撤销；复制载荷形状；粘贴空白段插入同 syncedId 且不 POST；只读可复制不可解除
- e2e：至少 1 条——插入同步块 → 复制引用 → 另处/另笔记粘贴出现同 syncedId → 解除同步后变为普通块且 ⌘Z 可恢复；兼容既有 `synced-block.spec.ts`

## 约束
- 只用现有设计 token 与共享 `Button` 等组件。
- 保持现有 e2e 选择器（`[data-synced-block]`、`data-synced-id` 等）；改 aria-label 须同步测试。
- 不杀 3000/3200；PROGRESS/TASK/PROMPT 只留本地不提交。

## 验收
1. 可编辑时顶栏/菜单可「解除同步」；内容保留为普通块；⌘Z 恢复同步容器；服务端记录仍在。
2. 「复制引用」成功可粘贴出**同一** `syncedId` 的同步块，且网络面板/mock 无多余 POST create（允许 GET/PATCH）。
3. 只读：可复制引用，不可解除。
4. 同步块菜单「创建副本」文案不再暗示「独立拷贝」。
5. tsc / lint（零警告）/ vitest 全过；相关 e2e（含既有 synced-block）过。
6. PR 描述先写用户能感受到的变化；CI 五项全绿后 squash 合并。
