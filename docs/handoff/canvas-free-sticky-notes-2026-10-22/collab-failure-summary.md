# 首轮协作 CI 失败记录

- run 39658957273，job 119426605873。
- 16/17 协作 E2E 通过，失败仅 note-backlinks.spec.ts:100：刷新后 Ctrl/Meta 点击已有有效链接，当前 URL 未跳到目标。
- trace 中点击前后的目标链接状态 RPC 均返回 active（200），不是目标失效；本任务未改笔记链路。
- 真实后端画布持久化用例已通过。计划重跑该 job 判断偶发失败，不扩展便签变更范围。
- 首次 gh run rerun --job 请求被 GitHub 拒绝（workflow 仍运行中），待完整 e2e-test 结束后再重跑。
- 原始诊断下载仅供定位；为避免保留测试鉴权信息，下载目录已删除，保留 GitHub job 链接和脱敏摘要。
