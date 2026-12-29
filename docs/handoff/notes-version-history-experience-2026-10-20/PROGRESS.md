# 勘察结论（实现前）

分支：`feat/notes-version-history-experience`（基于 `d9dfb37`，#477）。本文件只留本地，不提交。

## 两套历史 UI

- 列表卡片 `note-card.tsx`「历史版本」打开 `NoteHistoryDialog`：请求 `/api/notes/:id/versions`，说明是「最多保留 50 个」，恢复/删除用原生 `confirm`/`alert`，按钮 `opacity-0 group-hover`（触屏看不见），没有预览。
- 笔记页侧栏 `NoteHistoryPanel`：按天分组，脚注是「7 天内每小时一版，更早每天一版，共保留 90 天；命名版本不会被清理」。点版本走 `selectPreviewVersion`（supabase 拉 content）进入静态预览。命名版本用 `showPrompt` + `save_note_named_version`。
- 两套说法互相矛盾。目标是卡片改为 `/notes/<id>?panel=history`，页面 `openPanelExclusive("history")` 后清掉参数，并删除对话框。

## 确认框

- 笔记页 `restorePreviewVersion`：先 `flushDraftBeforeHistoryRestore`，再 `window.confirm`，再 POST 恢复。顺序必须保持，只换 `showConfirm`。
- 笔记页 `deleteNote`、列表页单删/批量删仍是原生 `confirm`。`showConfirm` 已在 `prompt-dialog.tsx`（`destructive` 把确认按钮变红），列表页删分组已经在用。
- 失败提示：笔记页用 `showToast`，列表页用 `toast`。删除版本失败也走 `toast`，不再 `alert`。

## 键盘与竞态

- 版本行是一列 `<button>`，没有 ↑/↓、Home/End、Esc，也没有 `scrollIntoView`。
- `selectPreviewVersion` 没有请求序号，连按会让旧响应盖住新预览。
- `hasOpenDialog()` 把任意 `role="listbox"` 当成弹层。侧栏若直接用 listbox，会挡住编辑器快捷键。列表用 `note-history-listbox`，并从 `hasOpenDialog` 排除。

## 改动导航与删除

- `diffChangedKeys` 在 `note-history-preview.tsx` 内，未导出。`.nv-changed` 只标版本侧顶层块。顶栏只写「正在查看某时的版本」。
- DELETE `/api/notes/:id/versions/:versionId` 已存在。侧栏没有删除入口。无编辑权限时不显示，依据 `deriveNotePageCapabilities().canEdit`。
- 行内不能再套 `<button>`（删除钮），版本行改为 `role="option"`。

## 样式

- 头部「命名版本 / 关闭 / 重试」是裸 button + `.note-history-*` 尺寸。改为共享 `Button`（ghost / sm / icon），类名保留，去掉与 Button 打架的宽高。
- `.nv-changed` 已用 `--primary`。强调态继续只用 `--primary` / `--ring`，不加新颜色，不在编辑器祖先加 transform。

## 测试与 e2e

- 已有 `note-history-load.test.ts`。没有历史面板/卡片测试。`page.test.tsx` mock 了 next/navigation，补 `useSearchParams` 后必须同步 mock。
- `apps/web/e2e` 不依赖旧对话框选择器。CI 五项：verify / db-test / e2e-test / sw-e2e / collab-e2e。

## 完成报告

已合并。PR [#478](https://github.com/joyworkon/Organize/pull/478)，squash 提交 `e83846d545054018e867f400fc8d3aaf8b311b3f`（`feat(notes): open version history in one sidebar with keyboard and in-app confirms (#478)`）。本地 `master` 已与 `origin/master` 快进对齐。功能分支已删除。本文件未提交。

### 用户能感受到的变化

- 笔记列表卡片「历史版本」打开这篇笔记，并直接展开右侧版本历史。地址里的 `?panel=history` 用过就去掉，刷新不会反复打开。
- 侧栏可以用 ↑/↓ 立刻预览，Home 到最新，End 到最早，Enter 预览当前项。正在看的那一行会标出来并滚进视野。Esc 先退出预览，再关侧栏。连按只保留最后一次预览。
- 预览顶栏写「与当前相比 N 处不同」；没有差异时写「与当前内容相同」。上一处 / 下一处会滚到对应改动并短暂加深。
- 恢复版本、删除某个历史版本、笔记页和列表里的「移入垃圾箱」（含批量）都改用应用内确认。删除类确认是红色按钮。失败用现有 toast。
- 有编辑权限时，每一行都能删除（悬停、键盘聚焦、触屏都看得到）。删掉正在看的版本会退出预览。只读不显示删除。
- 「命名版本」、关闭、重试与全站按钮一致。命名版本的保存方式、评论 / 目录 / 附件互斥没有改。

### 改动文件

- 改：`apps/web/app/(main)/notes/[id]/page.tsx`、`page.test.tsx`、`apps/web/app/(main)/notes/page.tsx`、`apps/web/app/globals.css`、`apps/web/components/notes/note-card.tsx`、`note-history-panel.tsx`、`note-history-preview.tsx`、`apps/web/lib/hooks/use-hotkey.ts`
- 删：`apps/web/components/notes/note-history-dialog.tsx`
- 增：`apps/web/lib/notes/note-history-diff.ts`、`note-history-nav.ts` 及各自测试；`note-history-panel.test.tsx`、`note-card.history.test.tsx`、`use-hotkey.test.ts`

### 测试

- 新增 24 项（差异计数与跳转 9、键盘与深链 7、listbox 不挡快捷键 2、侧栏键盘 / Esc / 删除 5、卡片历史入口 1）。
- `apps/web` 下 `npx tsc --noEmit`、`npm run lint`、`npx vitest run` 均通过。vitest：354 files passed，1 skipped；2859 tests passed，2 skipped。
- CI 五项全绿后才合并：verify 2m25s、db-test 2m25s、sw-e2e 4m34s、e2e-test 7m33s、collab-e2e 11m29s。

### 遗留

- `docs/wiki/02-modules.md` 仍列出已删除的 `note-history-dialog.tsx`。本次按任务范围没有改 wiki。
- 差异计数只算版本里出现的顶层块。当前正文多出来、版本里没有的块不计入 N，和 `.nv-changed` 一致。
- 没有在浏览器里手点这条新流程。交互由组件测试覆盖；现有 e2e 不走历史侧栏的键盘和差异跳转。
