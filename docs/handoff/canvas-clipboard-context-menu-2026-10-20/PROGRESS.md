# 构思画布复制 / 剪切 / 粘贴 + 右键菜单

分支：`feat/canvas-clipboard-context-menu`（从 master `71fb3cc` #472 拉出）。已 squash 合并，见文末完成报告。本文件只留本地，不要提交。

## 勘察结论

- `matchCanvasShortcut` 只认 select-all / duplicate(⌘D) / zoom / help。⌘C/⌘X/⌘V 没有入口。工作区 keydown（capture）在输入框、`editingBlockId`、只读/预览、弹层时提前返回；删除选区已经是一次 `apply`。
- `canvas-viewport` 的 `onPaste` 只收图片文件，并且挂在视口 div 上。`lastPointerWorldRef` 在 `pointermove` 里更新，初值 `{0,0}`，没有「指针是否还在视口内」的标记。e2e `canvas-insert.spec.ts` 把 paste 事件派发到 `[data-testid=canvas-viewport]`，图片路径必须保持。
- 选区：`block` / `blocks` / `free` / `frees` / `board` / `region`。`apply` 只按 `focus` 收成单选；多块要在 apply 之后 `select({kind:"blocks"})`（与 ⌘D 相同）。`focus.kind === "frees"` 已能直接变成多选。
- 可复用命令：`duplicateBlock` / `duplicateFreeItem`（含 `FREE_ITEM_DUPLICATE_OFFSET = 24`）/ `duplicateRegion` + `cloneRegionWithNewIds`（未导出）/ `deleteBlock` / `deleteFreeItem` / `deleteRegion` / `insertBlockAtTarget` / `createFreeText` / `relocateBlocks`。`insertBlockAtTarget` 失败时仍会克隆文档，粘贴必须在调用前做上限检查，失败时返回原 doc 引用。
- 上限：`maxFreeItems 100`、`maxBlocksPerColumn 20`、`maxBlocks 400`，另有 `maxRegionsPerBoard 20`。文本块进编辑用 textarea，不是 contentEditable。`isTypingTarget` 覆盖 input/textarea/select/contentEditable。
- 右键：共享 `components/ui/context-menu.tsx`（portal、Esc、点外部、`ContextMenuShortcut`）。笔记侧栏 `#469` 用同一套，菜单项 `ContextMenuIcon` + 文案，删除用 `text-destructive`。画布本身没有 `onContextMenu`。
- 剪贴板放模块级内存，才能跨同一标签页的不同画布；不写进文档 JSON。系统剪贴板只额外写一份纯文本，失败不影响画布内粘贴。

## 实现要点

- 纯函数 `lib/canvas/clipboard.ts`：复制深拷贝、粘贴换新 id、落点与整批上限。
- ⌘C/⌘X 在 keydown；⌘V 只走 paste 事件，避免按两次。
- 右键先改选区（已在多选里则保持），再用共享 ContextMenu。文本编辑目标保持浏览器原生菜单。

## 完成报告

### 用户能感受到的变化

- 选中一个或多个模块、一个或多个自由元素、或一个区块后，⌘C / ⌘X / ⌘V（Windows 为 Ctrl）可以复制、剪切、粘贴。副本是全新 id。一次 ⌘Z 撤掉整次粘贴，或把整次剪切恢复回来。
- 自由元素粘贴保持相对位置，左上角落在鼠标处。鼠标不在画布里时落在原位并偏移 24px。连续粘贴每次再偏一次。
- 选中单个模块时，粘贴的模块插在它后面。指针在区块里时插到命中的列或区块末尾。文本和图片在没有这些落点时变成自由元素；按钮、分割线和素材卡放到第一个版面最后一个区块末尾。区块插在当前选中区块之后，否则插在原区块之后。
- 自由元素 100、一列 20、模块 400、一个版面的区块 20，任一超限则整次不粘，并 toast「无法粘贴」。
- 图片文件粘贴不变。系统剪贴板只有纯文本、且画布内剪贴板为空或已过期时，这段文字变成一个自由文本。
- 右键模块、自由元素、区块标题或边框、版面空白：复制 / 剪切 / 粘贴 / 创建副本 / 删除，右侧有快捷键。右键画布空白只有「粘贴到此处」「全选」「缩放到适合」。不可用项置灰。Esc 或点外面关闭。
- 正在编辑文字、输入框或 contentEditable 时，复制、剪切、粘贴和右键仍是浏览器原生行为。只读或预览可以复制，不能剪切、粘贴或删除。属性栏「复制」仍是创建副本（⌘D）。
- 快捷键帮助在「全选画布模块」下增加复制、剪切、粘贴，原来的「复制选中…」改成「创建副本」。

### 改动文件

- `apps/web/lib/canvas/clipboard.ts`
- `apps/web/lib/canvas/clipboard.test.ts`
- `apps/web/components/canvas/canvas-clipboard-actions.ts`
- `apps/web/components/canvas/canvas-clipboard-actions.test.ts`
- `apps/web/components/canvas/canvas-context-menu.tsx`
- `apps/web/components/canvas/canvas-context-menu.test.tsx`
- `apps/web/components/canvas/canvas-shortcuts.ts`
- `apps/web/components/canvas/canvas-shortcuts.test.ts`
- `apps/web/components/canvas/canvas-shortcuts-dialog.tsx`
- `apps/web/components/canvas/canvas-viewport.tsx`
- `apps/web/components/canvas/canvas-workspace.tsx`
- `apps/web/components/canvas/canvas-block.tsx`
- `apps/web/components/canvas/canvas-board.tsx`
- `apps/web/components/canvas/canvas-free-item.tsx`
- `apps/web/components/ui/context-menu.tsx`（只导出已有的 `useContextMenu`）

### 测试

- 新增 28 个用例：剪贴板纯函数 18、一次撤销 / 上限 toast / 只读 5、菜单可用性与右键目标 5。快捷键匹配补了 ⌘/Ctrl+C/X/V（含 Shift/Alt 不触发、输入框保持原生）。
- 本地 `apps/web`：`npx tsc --noEmit` 通过，`npm run lint` 无警告，`npx vitest run` 为 2778 passed / 2 skipped（342 files passed，1 skipped）。
- CI 五项全绿后合并：verify 3m51s、db-test 1m37s、e2e-test 9m3s、sw-e2e 4m20s、collab-e2e 11m15s。

### PR 与合并

- PR：https://github.com/joyworkon/Organize/pull/473
- 合并提交：`3d41dc6f9d5e67b051e52d00d6989538c7b4e229`（`feat(canvas): copy, cut, and paste blocks, free items, and regions (#473)`）
- master 已 fast-forward 到该提交。功能分支已删除。

### 遗留问题

- 右键菜单里的「粘贴」是否可点，只看本标签页内存剪贴板。系统剪贴板里只有一段纯文本时，菜单项是灰的；⌘V 仍会把它粘成自由文本。
- 剪切图标是字符 ✂，没有新增图标。
- 一次删掉多个模块后，撤销不会恢复「多个模块」这个选区。这是原有行为：`blocks` 选区没有对应的 focus，撤销只恢复文档。
- 这次没有在浏览器里手点画布走右键和 ⌘V。验收靠单测和 CI e2e（图片粘贴、快捷键帮助里的「全选画布模块」、预览下 Ctrl+D 不复制）。

