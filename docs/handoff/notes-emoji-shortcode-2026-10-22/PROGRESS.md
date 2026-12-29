# 笔记「:关键词」emoji 建议 — 进度

> 本文件只留本地，不提交。分支：`feat/notes-emoji-shortcode`（基线 master `186091e`，PR #522 之后）。

## 状态
- [x] 2026-10-22 切分支（工作区其他 handoff PROGRESS 改动原样保留，不提交）
- [x] 纯数据层 emoji-catalog（255 条，含 callout 24 子集）/ emoji-recents（上限 8）
- [x] 触发扩展 emoji-trigger.ts（Suggestion + handleTextInput 短码直替换）
- [x] 浮层 emoji-suggest-menu.tsx（EditorPopover，listbox/option，Esc 不重开）
- [x] 接线 editor-extensions / tiptap-editor（emojiSuggestOpenRef 并入 isMenuOpen）
- [x] 单测 66+48 通过；全量 vitest 444 文件 3837 用例过；tsc / lint 过
- [x] e2e：新规格 3 条过；回归 page-link 5 + slash 1 过
- [x] PR 已开：https://github.com/joyworkon/Organize/pull/523
- [x] CI 五项全绿（verify 3m42s / db-test 1m24s / e2e-test 15m14s / sw-e2e 4m19s / collab-e2e 10m52s）
- [x] 已合并（squash）：master `1508100`，特性分支已删，本地 master 已同步

## 设计决策（边做边记）
- 照抄 page-link-trigger/page-link-menu 的 Suggestion + CustomEvent + EditorPopover 模式；不改文档结构/保存链/后端。
- 触发正则：`/(?:^|[\s\p{P}])(:([^\s:￼]{1,20}))$/u` —— 行首/空白/标点（含 CJK 标点）后可触发；`12:30`、`http://` 因前导为字母数字天然不触发；汉字「于:」同理不触发（e2e 移动用例因此必须另起段落）。
- callout-icons.ts 保持逐字不动（#500 行为与其测试零风险）；emoji-catalog 为超集，单测断言 24 项逐字包含。
- `:fire:` 直替换走 handleTextInput 插件：只有精确命中短码才拦截，未命中放行不吞字符；代码上下文（codeBlock/行内 code mark/公式）同样豁免。
- 😢 主短码定 `tear`（callout 的 😭 占 `cry`，主短码要求全表唯一）。
- 浮层无匹配时渲染 null 且键盘监听同时卸载，Enter/Tab 完全落回编辑器默认行为。
