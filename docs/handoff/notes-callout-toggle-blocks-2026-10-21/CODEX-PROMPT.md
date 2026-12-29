# OVERRIDE (2026-10-21 18:34 北京时间)
你现在是 **Codex gpt-6.1-sol**，不是 ZCode。Kode 已恢复 Codex，请忽略下文任何「你是 ZCode」「今天不要启动 Codex」的表述。继续完成验证、开 PR、CI 全绿后 squash 合并。

---
你在 /Users/k/Documents/ZCode/Organize，分支 feat/notes-callout-toggle-blocks。这是接力续做：上一轮（你自己，ZCode GLM-5.3）在 2026-10-21 17:14 北京时间撞 5 小时上限中断，限额约 19:20:49 北京时间已重置。

先读 docs/handoff/notes-callout-toggle-blocks-2026-10-21/ 下的 TASK.md、PROMPT.md、PROGRESS.md、HANDOFF.md（最后一节最重要），PROMPT.md 里的所有规则照旧有效。

工作区里的未提交改动是上一轮成果，保留并在其基础上继续，不要 reset/checkout 丢弃。实现与单测/e2e 文件大体已齐，重点做核对与验证，然后提交开 PR。

完成：对照 TASK 验收 → 本地 tsc/lint/vitest 全量 + e2e/notes-callout-toggle.spec.ts → 只提交本任务 apps/web 相关文件（勿纳入 docs/handoff 历史垃圾）→ 开 PR → CI 五项全绿后 squash 合并 → 切回 master 并 pull（被未提交文件挡住先 stash 再恢复）。

不 force push、不直推 master、不杀 3000/3200 端口进程、不覆盖 clone、开 PR 后不推只改文档/PROGRESS 的提交，PROGRESS.md 只留本地。额度约 3% 前在 HANDOFF.md 写交接。今天不要启动 Codex。

---

## Codex execution rules (mandatory)

1. Continue from the CURRENT uncommitted work on branch `feat/notes-callout-toggle-blocks`. Do not stash/discard/reset it. First read `docs/handoff/notes-callout-toggle-blocks-2026-10-21/HANDOFF.md` and `PROGRESS.md`.
2. Before committing, run typecheck (tsc), lint, vitest, and the relevant e2e specs (e.g. `apps/web/e2e/notes-callout-toggle.spec.ts`); fix failures.
3. Commit only the task's code/test files, push the branch, and open a PR against master.
4. Wait for ALL five CI checks to be green: verify, db-test, e2e-test, sw-e2e, collab-e2e. Fix and re-push if any fail. Then squash-merge the PR.
5. Never force push. Never push to master directly.
6. Keep PROGRESS.md / TASK.md / PROMPT.md files (any handoff dir) local and uncommitted.
7. After the PR is opened, do not push doc-only commits.
8. If returning to master is blocked by uncommitted files, `git stash -u`, switch, then `git stash pop` to restore them.
9. If your quota/usage drops to ~3% remaining, stop and write an updated HANDOFF.md in the task's handoff dir before quitting.
10. In your final report, state which model you used.
