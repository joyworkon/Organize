# 任务：给正文编辑器补 role="textbox" + aria-readonly 联动（承接 PR #378 遗留「选项 B」）（规划：五狗；执行：ZCode）

> 执行 Agent：ZCode（Codex 撞 ChatGPT usage limit，Oct 22 9:24 AM 前不可用）。若 ZCode 因额度/限流停下，写本目录 HANDOFF.md + PROMPT.md 后退出，规划方会换 Kimi。
> 难度：小到中（ARIA 属性 + 可编辑状态联动，需覆盖协作重建/播种锁）；按 Codex 规则相当于 gpt-6.1-sol 档。

仓库 /Users/k/Documents/ZCode/Organize，基线 master `5758cb2`（#378 已合并）。只做下面这件事，不要扩大范围。

## 背景（已证实，不要重复排查）
见 `docs/handoff/synced-block-editable-wait-2026-10-17/PROGRESS.md` 末尾「剩余事项」与 `docs/handoff/synced-block-click-target-2026-10-17/HANDOFF.md`。
正文编辑器（`apps/web/components/editor/tiptap-editor.tsx` 约 380 行 `editorProps.attributes`）渲染的 `.ProseMirror` 没有 `role="textbox"`。Playwright 的 `toBeEditable` 对「无 textbox 角色且 contenteditable=false」的元素立即抛错、不重试，所以协作重建/播种锁窗口里 `toBeEditable({ timeout: 20_000 })` 的超时等于没写（`apps/web/e2e/collab-revocation.spec.ts` 约 131 行仍是这种写法）。同时这也是真实的无障碍缺陷：读屏器不知道这是一个多行文本框、也不知道它当前只读。
注意：Playwright 对 role=textbox 的元素按 `aria-readonly` 判定可编辑；**只加 role 不加正确的 aria-readonly，锁定状态会被误判为可编辑**，比现在更糟。所以 aria-readonly 必须始终与 `editor.isEditable` 一致。

## 目标
`.ProseMirror` 始终带 `role="textbox"`、`aria-multiline="true"`，且 `aria-readonly` 在任何时刻都等于 `!editor.isEditable`（包括：初次挂载、`editable` prop 变化、`collabSeedBlocked` 播种锁开/关、协作会话定形重建出新 editor 实例之后）。不改任何其它行为。

## 执行步骤（按顺序，每步完成后追加写本目录 PROGRESS.md）
1. `git checkout master && git pull origin master`，确认 HEAD 为 `5758cb2` 或更新；`git checkout -b fix/editor-textbox-aria`。
2. 读 `tiptap-editor.tsx` 中 `useEditor({...})` 配置（约 370–400 行）和 `setEditable` 的 effect（约 455–458 行：`const want = editable && !collabSeedBlocked; if (editor.isEditable !== want) editor.setEditable(want);`），查清：编辑器创建时传入的 `editable` 初值、何时会新建 editor 实例（协作重建）、ProseMirror 在 setEditable/updateState 时是否会重算 `attributes`。把结论写 PROGRESS.md。
   另外 `rg -n 'getByRole\("textbox"' apps/web/e2e apps/web` 和单测里的 `getByRole("textbox")` / `getAllByRole("textbox")`，确认加 role 后不会让任何无 name、未限定范围的查询多匹配到编辑器（目前已知 `e2e/note-groups.spec.ts:12` 是限定在 dialog 内，安全）。结论写 PROGRESS.md。
3. 实现（最小改动，只动 `tiptap-editor.tsx`，必要时加一个可单测的小纯函数）：
   - `attributes` 里加 `role: "textbox"`、`"aria-multiline": "true"`；
   - 让 `aria-readonly` 跟随 `editor.isEditable`。推荐做法：`attributes` 改为函数形式，并在每次 `setEditable` 之后（以及 editor 实例创建后）确保 `aria-readonly` 被刷新；如果你在步骤 2 证实 ProseMirror 不会在 setEditable 时重算 attributes，就在上述 effect 里（依赖含 editor）对 `editor.view.dom` 直接 `setAttribute("aria-readonly", String(!editor.isEditable))`，并确保新 editor 实例创建时初值也正确。选哪种、为什么，写进 PROGRESS.md。
   - 不要给编辑器加 aria-label（会改变 getByRole 的 name 匹配，另议）。
   - **勿做**：不改 class、不改键盘/点击处理、不改 setEditable 的判定逻辑、不改协作/播种代码、不改 CSS、不新增依赖。
4. 测试：
   - 加一个 vitest 单测（放在编辑器已有测试旁边，沿用现有写法），至少覆盖：可编辑时 `role=textbox`、`aria-multiline=true`、`aria-readonly=false`；`editable=false`（或等价的锁定）时 `aria-readonly=true`；从锁定切回可编辑后变回 `false`。如果完整渲染编辑器在 jsdom 里太难，就把「算属性」抽成纯函数测纯函数，并在 PROGRESS.md 说明。
   - e2e 只做一处整理：`apps/web/e2e/synced-block.spec.ts` 约 60 行 `openNote` 里过时的注释（还写着「typeInBlock 的 toBeEditable 会在此窗口空等」，现已是 expect.poll）改成准确描述。**不要**改 `typeInBlock` 里的 expect.poll，也不要改 collab-revocation.spec.ts 的 `toBeEditable`（加了 role 后它会自然获得重试语义，由 CI 验证）。
5. 本地验证（仓库根）并记录退出码：`corepack pnpm -C apps/web exec tsc --noEmit`、`corepack pnpm -C apps/web lint`、`corepack pnpm -C apps/web exec vitest run`（基线 1920 passed / 2 skipped，应只多出你新加的用例）。**不在本地跑 e2e**（会占用 3000 端口上的服务）。
6. 提交 `fix(editor): expose textbox role and readonly state on editor`（只 add 你改的源码、测试和 synced-block.spec.ts；`docs/handoff/*` 保持未跟踪），push（osxkeychain 挂起就 `git -c 'credential.helper=!gh auth git-credential' push -u origin fix/editor-textbox-aria`），`gh pr create`，正文写清问题、改法、为什么 aria-readonly 必须联动、测试情况。
7. CI：等五项（verify / db-test / sw-e2e / e2e-test / collab-e2e）全绿；collab-e2e 首过后再用 `gh run rerun <run-id> --job <collab-e2e job id>` 重跑 1 次，2 次都过才算稳。每次结果写 PROGRESS.md。然后 `gh pr merge --squash --delete-branch`，`git checkout master && git pull origin master`，确认 master 含合并提交。
   - 任何 e2e 失败与 role/aria-readonly 有关（例如 getByRole 多匹配、toBeEditable 误判）：不要放宽断言，下载 artifact 取证，写 PROGRESS.md + HANDOFF.md 后退出，交规划方。
   - 与改动无关的失败（Docker Hub 限流等）可重跑该 job 一次，写明依据；修不了就停下写交接。

## 禁止
不 force push、不直推 master、不改全局 git 配置、不改 3000/3200 端口上的服务、不动 .env、不写密钥、不改 DB schema/RLS/RPC SQL、不 add docs/handoff/*、不加 skip/fixme/retry/slow/固定 waitForTimeout、不扩大范围。

## 额度与交接（必须遵守）
- 每完成一个步骤，就把进度追加写到本目录 PROGRESS.md（做了什么、当前分支/提交、下一步）。
- 若能查到自己的额度，剩余 ≤5% 时开始准备交接，≤3% 时立即停新工作。
- 遇到额度/限流/配额类报错，立刻停止编码，写本目录 HANDOFF.md（目标、分支、HEAD、已完成、未完成、验证结果、下一步）和可直接粘贴的 PROMPT.md，然后退出。（BigModel 504 Gateway Timeout 是可重试的网络错误，不算额度问题。）

## 结束汇报（中文）
做了什么、分支/提交/PR 链接、各验证命令结果、CI 结果（两次 collab-e2e）、是否合并及合并提交、剩余事项。
