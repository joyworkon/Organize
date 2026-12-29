接手 /Users/k/Documents/ZCode/Organize 的「笔记编辑/状态」收尾。先读同目录 HANDOFF.md，再读根 AGENTS.md、DESIGN.md、docs/design/note-edit-audit-2026-10-16.md 和 /Users/k/.codex/AGENTS.md 的额度规则。

当前分支 fix/notes-edit-state-reliability，已push HEAD 0f9258d1089e44dc075d13ab564012fbde539975；PR https://github.com/joyworkon/Organize/pull/349。最新CI run 38951612826；先查实时状态，不以本交接快照为最终结果。主修复和本地验证已完成：1723单测/9浏览器回归/tsc/lint/隔离mock build通过。前轮CI4/5通过，真实协作唯一失败为旧断言仍接受“笔记不存在”；artifact已确认实际是正确的“笔记加载失败”+重试。0f9258d更新该断言并强化无editor/重试入口，后续同步收敛断言不变；最新CI尚未确认。

继续检查最新提交全部必需CI。若失败查日志做最小修复；实现/集成用GPT-6.1 Sol，简单UI用GPT-6 Luna，复杂审查用GPT-6 Astra，报告实际调用模型，不声称主线程自动切换。通过后按已授权流程squash合并PR349、删特性分支、同步master并报告实际新HEAD。不要重开分支或重复已完成工作；不要直接push master/force push。保留原未提交docs/handoff/codex-resume-2026-10-16/与本交接目录。

不要扩scope：历史恢复未先保全当前稿、legacy任务块异步位置回填等已登记后续。保持editor/JSON/blockId/revision/mutation/queue/角色RPC/ydoc合同，不动用户3000/3200/.env，不在文档或回复写密钥。开始/长操作前/结束查五小时和周额度；任一约3%时优先准确交接，不把未合并说成完成，不兑换额度、不换号、不自动向其他任务发消息。

交接最后快照：五小时剩3%、周剩6%；最新CI verify/db-test/sw-e2e通过，e2e-test/collab-e2e仍运行，PR未合并。必须先查你的可用额度和CI；本轮原Agent按阈值停止，不代表任务完成。
