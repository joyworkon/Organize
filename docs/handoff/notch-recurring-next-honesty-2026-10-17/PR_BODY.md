## Summary

刘海面板完成重复任务后，下一次实例生成失败现在会显示“已完成，但下一次重复任务生成失败：<原因>”。保留完成写入、列表移除、任务通知和非重复任务撤销行为。

```text
complete
  applyTaskUpdate → 移除任务并 notify
  requestNextRecurringTask
    epoch 已过期 → return
    created / none → 原 message 提示
    error → 带失败原因的 alert
```

通过 notch.ts 纯函数映射提示。其他旧调用方 repository / task-queue-writer 留待后续，本轮仅处理刘海面板。

## Evidence

- **Before:** 源码核对发现旧调用丢弃返回值，RPC 失败也无条件显示绿色成功文案。
  **After:** created/none/error 三种结果由纯函数区分，等待生成结果后检查 epoch，再写入已有 message/error。
- `corepack pnpm -C apps/web exec tsc --noEmit`：退出码 0。
- `corepack pnpm -C apps/web lint`：退出码 0，无 ESLint 警告或错误。
- `corepack pnpm -C apps/web exec vitest run`：退出码 0；1912 passed / 2 skipped（含新增 3 个纯函数测试）。
- `git diff --check`：通过。未运行 Tauri 真机/NotchPanel 组件测试。

## Merge Danger

**Door:** two-way

可回退本次提交；无数据或协议迁移。

**Blast Radius:** notch

仅刘海面板重复任务完成后的结果提示和等待后的 epoch 校验。
