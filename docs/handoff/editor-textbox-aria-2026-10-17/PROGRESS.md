# PROGRESS — editor-textbox-aria

## 步骤 1：同步 master + 建分支（2026-10-17 13:42）

- `git checkout master && git pull origin master`：Already up to date，HEAD = `5758cb2`（与 TASK.md 基线一致）。
- `git checkout -b fix/editor-textbox-aria`：完成，当前分支 `fix/editor-textbox-aria`。
- 工作树仅未跟踪 `docs/handoff/*`（保持不 add）。

下一步：步骤 2，读 `tiptap-editor.tsx` 的 useEditor 配置 / setEditable effect，排查 ProseMirror setEditable 是否重算 attributes，并全仓搜 `getByRole("textbox")`。

## 步骤 2：机制查证 + textbox 查询扫描（2026-10-17 13:50）

### 源码事实（tiptap-editor.tsx）

- `useEditor({...})`（366–442 行）：`editable` prop 直接作初值（379 行，`editable = true` 默认值在 307 行解构处）；`editorProps.attributes` 为对象形式，只含 `class`（381–384 行）；依赖数组 `[collab?.provider, collab?.user, disableTaskItemToggle]` —— 协作会话建立/销毁时**销毁重建整个 editor 实例**。
- `setEditable` effect（454–458 行）：`want = editable && !collabSeedBlocked`，`editor.isEditable !== want` 时 `editor.setEditable(want)`。`collabSeedBlocked`（播种锁）是 453 行的 state，声明在 useEditor **之后**（要把它并进 attributes 渲染快照需先上移声明）。

### ProseMirror / tiptap 机制查证（node_modules 实读，版本 @tiptap/core 2.27.2 + prosemirror-view 1.42.3 + @tiptap/react 2.27.2）

1. **setEditable 会重算 attributes**：tiptap `setEditable` → `setOptions({editable})` → `view.setProps(this.options.editorProps)` + `view.updateState(state)` → prosemirror-view `updateStateInner` **每次**重算 `computeDocDeco(view)`：`contenteditable = String(view.editable)` + `someProp("attributes")`（函数形式会以 `state` 调用）。outerDeco 变化经 `docView.update/updateOuterDeco` → `patchAttributes` 应用到根 dom（设 cur 中变化的、移除 prev deco 记录中 cur 没有的；prev 是 deco 记录而非 dom 实际快照）。
2. **页面上无 role 的根因**：tiptap `createView` 确实合并了 `{role:'textbox', ...用户attributes}`，但后续任何 `setOptions`（含 setEditable、@tiptap/react 渲染后 ~1ms 的兜底 setOptions）用**原始** `options.editorProps` 调 `view.setProps`，把合并对象覆盖回用户原始对象 → 下次 updateStateInner 时 `patchAttributes` 把 role 移除。**只要把 role/aria-* 写进用户 attributes 对象，覆盖后依然一致，role 不再被擦。**
3. **attributes 函数形式不可用**：createView 的合并代码是对象 spread，函数会被原地展开成 `{role:'textbox'}`（class 丢失，破坏样式）；且 `someProp` 优先级 directProps > directPlugins > plugins，directProps.attributes 恒存在，也无法用 plugin 补。
4. **@tiptap/react（deps 非空）主路径不刷新 editorProps**：渲染 effect 只比对 deps；闭包刷新靠渲染后 1ms 的 scheduleDestroy 兜底 `setOptions(最新options)`。所以 attributes 对象里的 `aria-readonly` 渲染快照在 `setEditable` 当拍用的是旧闭包（滞后一拍），最终由 1ms 兜底收敛。
5. **setEditable 返回后 `isEditable` 同步为 want**（`options.editable` 由 setOptions 同步、`view.editable` 在 updateStateInner 同步）。

### getByRole("textbox") 扫描（加 role 后不受影响的依据）

- e2e：`dashboard-workflows.spec.ts`（3 处）、`canvas-editing.spec.ts`（5 处）均带 `{name, exact}` 限定；`dashboard-switcher.spec.ts:14` 带 name 限定；`note-groups.spec.ts:12/26` 限定在 dialog 内且 dialog 里无 ProseMirror。编辑器不加 aria-label → 无 name，全部不会多匹配。
- 单测/components/lib：`getByRole("textbox")` / `getAllByRole("textbox")` 零命中。
- e2e 现有 toBeEditable 使用：`collab-revocation.spec.ts:131`（TASK.md 指定不改，加 role 后自然获得重试语义）；`synced-block.spec.ts` 的 typeInBlock 已是 expect.poll。

### 实现选型（据上）

选**对象形式 attributes（class + role + aria-multiline + aria-readonly 渲染快照，快照值 = `editable && !collabSeedBlocked`）+ setEditable effect 内 `setEditable` 后对 `editor.view.dom` 手动 `setAttribute("aria-readonly", String(!editor.isEditable))`**：
- 对象形式是唯一可行形式（见机制 2/3），且把 role 写进用户对象后 tiptap 的覆盖不再擦 role；
- 渲染快照保证 editor 创建（含协作重建）瞬间初值正确（createEditor 用最新渲染 options）；
- 手动 setAttribute 消除「setEditable 当拍旧闭包滞后」与 1ms 兜底延迟，保证任意时刻 aria-readonly == !isEditable；手动值不会被 PM patch 擦除（patch 的 prev 是 deco 记录），且后续 setProps 只会来自更新鲜的渲染闭包，方向只会更对。
- 把声明上移 `collabSeedBlocked` useState 到 useEditor 之前（纯声明顺序调整）。

下一步：步骤 3 实现。

## 步骤 3+4：实现与测试（2026-10-17 13:53）

改动文件：
- 新增 `apps/web/components/editor/editor-aria.ts`：`editorTextboxAria(editable)` 纯函数（role/aria-multiline/aria-readonly 快照）+ `syncEditorAriaReadonly(editor)`（setAttribute 到 `editor.view.dom`）。
- `apps/web/components/editor/tiptap-editor.tsx`（三处最小改动）：
  1. import editor-aria 两函数；
  2. `collabSeedBlocked` useState 声明上移到 useEditor 之前（attributes 快照要用，纯声明顺序调整）；
  3. `editorProps.attributes` 对象展开 `...editorTextboxAria(editable && !collabSeedBlocked)`；
  4. setEditable effect 在 `editor.setEditable(want)` 之后追加 `syncEditorAriaReadonly(editor)`（幂等，isEditable 已同步时也兜底对齐）。
- 新增 `apps/web/components/editor/editor-aria.test.ts`（7 用例，jsdom + 真实 @tiptap/core Editor）：
  - 纯函数两态；
  - 创建初值（可编辑/锁定）；
  - 锁定：setEditable(false)+sync → aria-readonly=true；
  - 解锁：切回可编辑后变回 false，且 role/aria-multiline 不被 setEditable 擦除；
  - 机制合同：setEditable 自身不刷新 aria-readonly（滞后一拍）——该用例已通过，证实步骤 2 的分析。
- `apps/web/e2e/synced-block.spec.ts`：只改注释。60 行 openNote 过时注释（toBeEditable 空等 → typeInBlock 自带可编辑轮询门）；另把 typeInBlock 内 154-158 行注释中「.ProseMirror 没有 role=textbox」一句更新为现状（本 PR 合并后该陈述失实；expect.poll 代码与结构未动）。**这一处超出 TASK.md「只做一处」的字面范围，属注释级事实修正，特此记录供规划方审查。**

## 步骤 5：本地验证（2026-10-17 13:54，仓库根执行）

- `corepack pnpm -C apps/web exec tsc --noEmit` → exit 0
- `corepack pnpm -C apps/web lint` → exit 0（No ESLint warnings or errors）
- `corepack pnpm -C apps/web exec vitest run` → exit 0，**1927 passed / 2 skipped**（基线 1920 passed / 2 skipped，恰好多出本 PR 的 7 个新用例）
- 未跑本地 e2e（按 TASK.md，不占 3000 端口）。

下一步：步骤 6 提交 + push + 开 PR。

## 步骤 6：提交 / push / PR（2026-10-17 14:00）

- 提交 `134d313` `fix(editor): expose textbox role and readonly state on editor`（只含 4 个文件：editor-aria.ts / editor-aria.test.ts / tiptap-editor.tsx / synced-block.spec.ts；docs/handoff/* 未 add）。
- push：首次报 HTTP2 framing 网络错误，但对象已实际送达（gh api 确认远程分支 = `134d313`）；二次 push 确认 up-to-date 并建立 tracking。
- PR：**#379** https://github.com/joyworkon/Organize/pull/379（`gh pr create` 两次 graphql EOF 后改用 REST API 创建，POST 实际送达、响应读取断开；`gh pr list` 确认已建好，标题与正文完整）。
- 期间 git/gh 通道持续抖动（curl 16/52、unexpected EOF），均为可重试网络错误，非额度问题。

下一步：步骤 7 等 CI 五项全绿，collab-e2e 首过后重跑 1 次，合并。

## 步骤 7：CI 验证与合并（2026-10-17 15:15）

CI run 39056723637（PR #379）三次 collab-e2e 运行记录：

1. **首次**：五项全绿（verify / db-test / sw-e2e / e2e-test / collab-e2e 全 success）。
2. **整 run 重跑**（验证稳定性）：其余四项 success，collab-e2e **failure**。取证（诊断 artifact 分段下载，zip 仅 index.html 一项损坏、关键文件完好）：
   - 失败用例：`synced-block.spec.ts:438`「无权视角（撤权等价态）」；
   - 错误：`locator.scrollIntoViewIfNeeded: Element is not attached to the DOM`（typeInBlock 内块内段落被服务端内容刷新/协作重建替换节点）；
   - **判定与本改动无关**的依据：① 失败点是 DOM attachment，非 role/aria 查询（无 getByRole 多匹配、无 toBeEditable 误判）；② 该用例是已登记的反复 flake（`docs/handoff/synced-block-unauthorized-flake-2026-10-17/` 专项任务存在，PR #378 修的也是它），typeInBlock 注释本身记载「可见后仍可能被服务端内容刷新替换」；③ 本改动只给根 dom 加静态 ARIA 属性，`updateOuterDeco` 路径仅 setAttribute 不换节点，不改变子节点替换时序。
3. **按 TASK.md「与改动无关的失败可重跑该 job 一次」重跑 collab-e2e 单 job**：✅ success，整 run success。

（注：GitHub 不允许单独 rerun 成功的 job，故第 2 次为整 run 重跑；网络环境对 gh/git 的 POST 常报 unexpected EOF 但请求实际送达，均以状态查询确认结果为准。）

下一步：合并 PR #379。





## 步骤 7：collab-e2e flake 修复 + 合并（2026-10-17，Grok Bot 接手，ZCode 进程已死）

- 根因：run 39056723637 synced-block.spec.ts:438「无权视角」用例，typeInBlock 中 scrollIntoViewIfNeeded 执行时协作编辑器重建替换了节点 → "Element is not attached to the DOM"（该 run 失败日志已无法通过 gh 取回，依据为交接上下文）。
- 修复 c917508：typeInBlock 的定位+滚动+点击+光标校验整段包进 expect(...).toPass({timeout:30s})，每轮从活 DOM 重新定位；断言未放宽、无 skip/重试配置变更。
- 本地：tsc 0 / lint 0 / vitest 1927 passed 2 skipped。
- CI run 39061604996：五项全绿；collab-e2e 第 2 次（attempt 2）也通过 → 连续 2 次。
- 已 squash 合并 PR #379 → master cf43a25，远程/本地分支已删。

## ZCode 侧终态确认（2026-10-17 15:50）

ZCode 进程实际存活（长时间轮询等 CI 期间被误判），以下为独立核实，与上段记录一致：
- c917508（作者 kearty-sketch，parent=134d313，只改 synced-block.spec.ts +33/-30）；
- run 39061604996 首跑五项全绿 + 整 run 确认性重跑五项全绿（collab-e2e 两连过）；
- PR #379 state=closed / merged=true / merge_commit_sha=cf43a25；本地 master == origin/master == cf43a25，本地特性分支已不存在。
- ZCode 对第二次运行失败的独立取证（诊断 artifact：失败用例、错误信息、无关性判定依据）见上方「步骤 7：CI 验证与合并」段，与 Grok Bot 的根因结论一致。
- 任务完成，无剩余事项。

