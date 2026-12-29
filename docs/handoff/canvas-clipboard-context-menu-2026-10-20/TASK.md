# 任务：构思画布 复制 / 剪切 / 粘贴 + 右键菜单（canvas-clipboard-context-menu-2026-10-20）

## 用户能感受到的变化（目标）
在构思画布里选中模块、多个模块、自由元素（单个或框选的多个）或区块后，按 ⌘C/⌘X/⌘V（Windows Ctrl）能像其它白板工具一样复制、剪切、粘贴；粘贴落在鼠标所在位置（或在原位偏移），一次 ⌘Z 撤销。右键点画布上的元素会弹出统一的右键菜单（复制 / 剪切 / 粘贴 / 创建副本 / 删除，按选区可用性置灰），右键空白处可「粘贴到此处」。

## 现状问题（已查代码）
- `apps/web/components/canvas/canvas-shortcuts.ts` 只有 select-all / duplicate(⌘D) / zoom-* / help，**没有 ⌘C / ⌘X / ⌘V**。
- `apps/web/components/canvas/canvas-viewport.tsx` 的 `onPaste`（约 278 行）只处理剪贴板里的**图片文件**，其余直接忽略；`lastPointerWorldRef` 已记录最近鼠标世界坐标，可复用作粘贴落点。
- 画布里**没有任何右键菜单**（`onContextMenu` 只在 `components/database/view-switcher.tsx` 用过）；共享组件 `components/ui/context-menu.tsx` 已存在但画布未使用。
- 已有可组合的命令：`lib/canvas/commands.ts` 的 `duplicateBlock`、`duplicateFreeItem`、`duplicateRegion`、`deleteBlock`、`deleteFreeItem`、`deleteRegion`、`insertBlockAtTarget`、`createFreeText/createFreeImage`、`relocateBlocks`；`canvas-shortcuts.ts` 的 `duplicateCanvasSelection` / `commitCanvasDuplicate`；`free-item-actions.ts` 的 `applyDeleteFreeItems`。
- 选区类型见 `components/canvas/canvas-store.ts` `CanvasSelection`（blocks / block / free / frees / board / region）。上限见 `lib/canvas/validation.ts` `CANVAS_LIMITS`（maxFreeItems 100、maxBlocksPerColumn 20、maxBlocks 400）。

## 目标行为
1. **画布内剪贴板（纯函数 + store）**
   - 新增纯函数模块（建议 `lib/canvas/clipboard.ts`）：`copyCanvasSelection(doc, selection)` 生成剪贴板载荷（深拷贝的 blocks / freeItems / region，记录来源原点用于相对位置）；`pasteCanvasClipboard(doc, payload, target)` 返回 `CanvasCommandResult`，所有新对象**换新 id**（item.id 与 block.id 都换，复用 `defaultIdGenerator` 方式），自由元素保持彼此相对位置、zIndex 用 nextZIndex 递增。
   - 粘贴落点规则：
     - 载荷是自由元素：以鼠标世界坐标为左上锚点落下；若鼠标不在可视区内或是键盘触发且鼠标位置未知，则在原位 +偏移（复用 `FREE_ITEM_DUPLICATE_OFFSET`），连续粘贴每次再偏移一次。
     - 载荷是模块：若当前选中某个模块，则插在该模块后（同列）；否则若鼠标在某区块内，用现有 `hitTestInsertPosition` / `insertBlockAtTarget` 插入；都没有时，**文本/图片模块**转成自由元素落在鼠标处，其他类型（按钮、分隔线、素材卡）插到第一个版面最后一个区块末尾，或不可放时 toast 提示。
     - 载荷是区块：插在当前选中区块之后，否则在原区块之后（复用 `duplicateRegion` 的插入逻辑思路）。
   - 超上限（自由元素 100 / 每列 20 块 / 总块 400）时整体不粘贴并 toast 说明，不做半截粘贴。
   - 剪切 = 复制 + 一次 apply 删除（撤销一次恢复）。粘贴 = 一次 apply（撤销一次全部撤回）。粘贴后选中新对象（多个时用 blocks / frees 选区）。
   - 剪贴板内容放在 canvas store（或模块级内存，按画布 id 区分亦可），跨同一标签页的不同画布可粘贴即可；**同时**写入系统剪贴板一份纯文本（文本块内容拼接），方便粘贴到笔记等别处——写系统剪贴板失败不影响画布内粘贴。
   - 系统剪贴板里是图片文件时仍走原图片粘贴；系统剪贴板只有纯文本且画布内剪贴板为空/已过期（以系统剪贴板文本与上次写入文本不同来判定）时，把纯文本粘成一个自由文本元素（`createFreeText`）落在鼠标处。
2. **快捷键**：`matchCanvasShortcut` 增加 `copy` / `cut` / `paste`（⌘/Ctrl + C/X/V，不带 Shift/Alt），沿用现有 isTypingTarget / 编辑态 / 弹窗 / previewMode / readOnly 守卫：只读或预览时只允许复制，不允许剪切/粘贴。注意 ⌘V 要兼容浏览器原生 paste 事件（建议统一在 paste 事件里处理，keydown 只处理 copy/cut，避免重复粘贴），文本编辑中（编辑块、输入框）保持原生行为。快捷键帮助弹窗 `canvas-shortcuts-dialog.tsx` 补上这三项。
3. **右键菜单**：用共享 `components/ui/context-menu.tsx`（不要引入新库），在模块、自由元素、区块标题/边框、版面空白处右键：先把右键目标设为选区（若目标已在多选里则保持多选），弹出菜单：复制 / 剪切 / 粘贴 / 创建副本（⌘D）/ 删除（⌫），右侧显示快捷键标签（用 `canvasShortcutLabels`）；画布空白处右键只显示「粘贴到此处」「全选」「缩放到适合」。不可用项置灰（只读、无剪贴板、选区为版面等）。文本编辑中右键保持浏览器原生菜单。菜单样式用现有 token，与笔记侧栏右键菜单（#469）一致。
4. 不改：blockId 规则 / document JSON 结构 / revision / 保存队列 / 角色 RPC / ydoc 保存顺序；不在画布或编辑器祖先加 transform/contain；保持现有 e2e 选择器。

## 主要改动文件（预计）
- 新增 `apps/web/lib/canvas/clipboard.ts` + `clipboard.test.ts`
- `apps/web/components/canvas/canvas-shortcuts.ts`（+ test）、`canvas-shortcuts-dialog.tsx`
- `apps/web/components/canvas/canvas-workspace.tsx`（keydown 接线、右键菜单挂载）
- `apps/web/components/canvas/canvas-viewport.tsx`（paste 事件扩展、空白右键）
- `apps/web/components/canvas/canvas-block.tsx`、`canvas-free-item.tsx`、`canvas-board.tsx`（onContextMenu 选中目标）
- 可能 `canvas-store.ts`（剪贴板状态）

## 验收标准
- 选中单个/多个模块、单个/多个自由元素、区块，⌘C→⌘V 能粘出副本且 id 全新，⌘Z 一次撤销整次粘贴；⌘X 后元素消失，⌘Z 一次恢复。
- 自由元素粘贴保持相对位置并落在鼠标处；连续 ⌘V 不叠在同一位置。
- 超上限整体拒绝并 toast；只读/预览下 ⌘X/⌘V 无效、⌘C 可用。
- 编辑文本块或输入框内 ⌘C/⌘X/⌘V 仍是原生文本行为，不触发画布剪贴板。
- 图片文件粘贴仍正常；系统剪贴板纯文本可粘成自由文本。
- 右键元素/空白出现对应菜单，菜单项可用性正确，Esc/点外部关闭。
- 新增单测：clipboard 纯函数（复制/剪切/粘贴各选区类型、换 id、相对位置、上限、偏移）、`matchCanvasShortcut` 新键；必要的组件测（右键菜单项可用性）。
- 本地 `npx tsc --noEmit`、lint、`npx vitest run` 全过；CI 五项全绿后 squash 合并。
