import { describe, expect, it } from "vitest";
import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { config, isAuthExemptPath } from "./middleware";

it("公共字体分片不经鉴权或跳转，正文与 API 仍经中间件", () => {
  const matches = (url: string) => unstable_doesMiddlewareMatch({ config, url });
  expect(matches("/fonts/misans/cs.2f934f6a30be65c8.0.woff2")).toBe(false);
  expect(matches("/fonts/misans/lt.1c8ba56c4cd96839.5.woff2?v=1")).toBe(false);
  expect(matches("/fonts/misans/private")).toBe(true);
  expect(matches("/api/download/file.woff2")).toBe(true);
  expect(matches("/notes/123")).toBe(true);
});

/**
 * 免登录豁免判定（P2-03）：真实后端下 /api/health 与 /api/cron/* 的调用方
 * 都没有 Supabase session cookie（部署平台探活、GitHub Actions 带 Bearer）。
 * 一旦被重定向到 /login，探活失效、提醒链路整体不可用；
 * CI 的 mock smoke 因中间件在 mock 下整体跳过鉴权而覆盖不到这条路径。
 */
describe("isAuthExemptPath", () => {
  it("放行无 session 的服务端调用方", () => {
    expect(isAuthExemptPath("/api/health")).toBe(true);
    expect(isAuthExemptPath("/api/cron/task-reminders")).toBe(true);
  });

  it("放行既有的公开入口", () => {
    expect(isAuthExemptPath("/login")).toBe(true);
    expect(isAuthExemptPath("/auth/callback")).toBe(true);
    expect(isAuthExemptPath("/s/abc123")).toBe(true);
  });

  it("放行 SW 脚本与离线回退页（SW 脚本请求不允许重定向，A04）", () => {
    expect(isAuthExemptPath("/sw.js")).toBe(true);
    expect(isAuthExemptPath("/offline.html")).toBe(true);
    // 精确匹配：同前缀的其它路径不豁免
    expect(isAuthExemptPath("/sw.js/extra")).toBe(false);
    expect(isAuthExemptPath("/offline.htmlx")).toBe(false);
  });

  it("不放行同前缀的其它路径（health 精确匹配）", () => {
    expect(isAuthExemptPath("/api/healthz")).toBe(false);
    expect(isAuthExemptPath("/api/health/detail")).toBe(false);
    expect(isAuthExemptPath("/api/cron")).toBe(false);
  });

  it("受保护的数据接口与页面仍需登录", () => {
    expect(isAuthExemptPath("/library")).toBe(false);
    expect(isAuthExemptPath("/api/reading-items")).toBe(false);
    expect(isAuthExemptPath("/api/account")).toBe(false);
  });
});
