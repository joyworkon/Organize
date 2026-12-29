## Summary

离线完成重复任务后，字段已同步但下一次实例生成失败时，工作台与详情页会额外显示失败数量及第一条错误消息。

```diff
 回放 applied + done
-  generateNextRecurringTask → 丢弃生成失败
+  requestNextRecurringTask → onRecurringNextError → 两个页面汇总 toast
   op 仍返回 { error: null }
```

保留原有同步成功、dead-letter 提示及 already_applied 不补生成的行为。按任务范围，未修改 repository.ts 的 updateTaskStatus（当前没有外部调用方）。

## Evidence

- **Before:** writer 丢弃旧 helper 返回值，生成失败与无需生成均折叠为 null，页面只显示同步成功。
  **After:** 新增 5 例 writer 单测，覆盖生成失败回调且 op 成功、created/none 无回调、already_applied 不生成、不传 options 时失败不抛错。
- `corepack pnpm -C apps/web exec tsc --noEmit`：通过，退出码 0。
- `corepack pnpm -C apps/web lint`：通过，退出码 0，无 ESLint 警告或错误。
- `corepack pnpm -C apps/web exec vitest run`：通过，退出码 0，1917 passed / 2 skipped。

- CI 五项全绿：verify / db-test / sw-e2e / e2e-test / collab-e2e。collab 首轮在 synced-block.spec.ts:357 等待“同步失败”15s 超时，与 #368 已记录的笔记同步块时序抖动一致，且不经过本次任务页面/writer；按任务书仅重跑该 job 一次后通过（11m54s），未修改范围外代码。

## Merge Danger

**Door:** two-way

可回滚代码提交，无数据迁移或依赖变更。

**Blast Radius:** tasks

仅影响任务工作台与详情页的离线回放补生成失败反馈，字段同步成功仍按成功处理。
