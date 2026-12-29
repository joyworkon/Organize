import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it, expect } from "vitest";
import { buildFingerprint, currentBuild, localCollabConfig, lockLocalBuild } from "./local-web.mjs";

it("防止同时构建覆盖正在使用的资源，退出后可再次启动", () => {
  const dir = mkdtempSync(join(tmpdir(), "organize-lock-"));
  try {
    const release = lockLocalBuild(dir);
    expect(() => lockLocalBuild(dir)).toThrow("本机版正在运行或编译");
    release();
    lockLocalBuild(dir)();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

it("本地版仅复用完整、同配置、同源码的产物，不复用测试库、mock 或开发构建", () => {
  const root = mkdtempSync(join(tmpdir(), "organize-build-"));
  const web = join(root, "apps/web");
  const env = { NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321" };
  try {
    for (const path of ["app", "public", ".next-local", "scripts", "../../packages/shared/src"]) {
      mkdirSync(join(web, path), { recursive: true });
    }
    const stamp = buildFingerprint(web, env);
    const put = (path: string, value: string) => writeFileSync(join(web, path), value);
    for (const name of ["BUILD_ID", "server", "static", "routes-manifest.json"]) {
      put(".next-local/" + name, "ok");
    }
    put("public/sw.js", "generated");
    expect(currentBuild(web, stamp)).toBe(false);
    put(".next-local/local-build", stamp);
    expect(currentBuild(web, buildFingerprint(web, env))).toBe(true);
    for (const extra of [
      { NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:56321" },
      { NEXT_PUBLIC_COLLAB_WS_URL: "ws://127.0.0.1:1420" },
      { NEXT_PUBLIC_MOCK_BACKEND: "true" },
      { ORGANIZE_E2E: "true" },
    ]) expect(currentBuild(web, buildFingerprint(web, { ...env, ...extra }))).toBe(false);
    for (const path of ["app/page.tsx", "../../packages/shared/src/notes.ts", "../../pnpm-lock.yaml", ".env.local"]) {
      put(path, "changed");
      expect(currentBuild(web, buildFingerprint(web, env))).toBe(false);
      rmSync(join(web, path));
      expect(currentBuild(web, buildFingerprint(web, env))).toBe(true);
    }
    rmSync(join(web, ".next-local/BUILD_ID"));
    expect(currentBuild(web, stamp)).toBe(false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

it("本机协作仅指向回环地址，环境变量优先，拒绝 mock 和云端库", () => {
  const dir = mkdtempSync(join(tmpdir(), "organize-env-"));
  try {
    const local = "http://127.0.0.1:54321";
    writeFileSync(join(dir, ".env.local"), "NEXT_PUBLIC_SUPABASE_URL=" + local + "\nNEXT_PUBLIC_SUPABASE_ANON_KEY=test");
    const config = localCollabConfig(dir, { NEXT_PUBLIC_SUPABASE_ANON_KEY: "override" });
    expect(config).toEqual({
      SUPABASE_URL: local, SUPABASE_ANON_KEY: "override", COLLAB_HOST: "127.0.0.1", PORT: "1420",
    });
    expect(() => localCollabConfig(dir, { NEXT_PUBLIC_MOCK_BACKEND: "true" })).toThrow();
    expect(() => localCollabConfig(dir, { NEXT_PUBLIC_SUPABASE_URL: "https://localhost.example.com" })).toThrow();
    writeFileSync(join(dir, ".env.development.local"), "NEXT_PUBLIC_SUPABASE_URL=http://localhost:56321");
    writeFileSync(join(dir, ".env.production.local"), "NEXT_PUBLIC_SUPABASE_URL=https://cloud.example.com");
    expect(localCollabConfig(dir, { NODE_ENV: "development" }).SUPABASE_URL).toBe("http://localhost:56321");
    expect(() => localCollabConfig(dir, { NODE_ENV: "production" })).toThrow();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
