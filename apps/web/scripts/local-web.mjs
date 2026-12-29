// 日常本机版。只复用由本脚本成功构建，且源码、依赖和客户端环境均一致的产物。
// 与 next dev、普通 next build 分目录，不能把 E2E 的 mock 或测试库地址带回日常使用。
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";

const web = fileURLToPath(new URL("../", import.meta.url));
const next = createRequire(import.meta.url).resolve("next/dist/bin/next");

export function buildFingerprint(directory, env) {
  const hash = createHash("sha256");
  const add = (name, value) => hash.update(name).update("\0").update(String(value.length)).update("\0").update(value);
  add("node", process.version);
  for (const name of Object.keys(env).sort()) {
    if (name.startsWith("NEXT_PUBLIC_") || name === "ORGANIZE_E2E") add(name, env[name]);
  }
  function visit(path) {
    for (const entry of readdirSync(join(directory, path), { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (["node_modules", ".turbo", "dist", ".DS_Store"].includes(entry.name)) continue;
      const name = join(path, entry.name);
      if (entry.isDirectory()) visit(name);
      else if (entry.isFile() && name !== join("public", "sw.js")) add(name, readFileSync(join(directory, name)));
    }
  }
  for (const path of ["app", "components", "hooks", "lib", "public", "scripts", "types", "../../packages", "../../patches"]) {
    if (existsSync(join(directory, path))) visit(path);
  }
  for (const name of [
    "../../pnpm-lock.yaml", "../../pnpm-workspace.yaml", "../../package.json",
    "package.json", "next.config.mjs", "postcss.config.mjs", "tailwind.config.ts",
    "tsconfig.json", "tsconfig.local.json", "middleware.ts", "instrumentation.ts",
    ".env", ".env.local", ".env.production", ".env.production.local",
  ]) {
    if (existsSync(join(directory, name))) add(name, readFileSync(join(directory, name)));
  }
  return hash.digest("hex");
}

export function currentBuild(directory, fingerprint) {
  const dist = join(directory, ".next-local");
  const marker = join(dist, "local-build");
  return ["BUILD_ID", "server", "static", "routes-manifest.json", "local-build"].every(
    (name) => existsSync(join(dist, name))
  ) && existsSync(join(directory, "public/sw.js")) && readFileSync(marker, "utf8") === fingerprint;
}

// 双击两次或同时切换协作模式时，第二次 next build 会清空正在使用的静态资源。
export function lockLocalBuild(directory) {
  const file = join(directory, ".next-local.lock");
  const owner = String(process.pid);
  const acquire = () => writeFileSync(file, owner, { flag: "wx", mode: 0o600 });
  try {
    acquire();
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
    const pid = Number(readFileSync(file, "utf8"));
    let stale = false;
    if (Number.isSafeInteger(pid) && pid > 0) {
      try { process.kill(pid, 0); } catch (check) { stale = check.code === "ESRCH"; }
    }
    if (!stale) throw new Error("本机版正在运行或编译，请先关闭上一个启动窗口。");
    rmSync(file);
    acquire();
  }
  return () => {
    if (existsSync(file) && readFileSync(file, "utf8") === owner) rmSync(file);
  };
}

// --collab 仅在显式选择时启动同机服务，绝不把云端的登录令牌交给本地测试进程。
export function localCollabConfig(directory, env) {
  const values = {};
  const mode = env.NODE_ENV === "development" ? "development" : "production";
  for (const name of [".env", `.env.${mode}`, ".env.local", `.env.${mode}.local`]) {
    const file = join(directory, name);
    if (existsSync(file)) Object.assign(values, parseEnv(readFileSync(file, "utf8")));
  }
  Object.assign(values, env);
  const url = values.NEXT_PUBLIC_SUPABASE_URL;
  const key = values.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key || values.NEXT_PUBLIC_MOCK_BACKEND === "true" ||
      !/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/.test(url)) {
    throw new Error("本机协作需要运行本地 Supabase 并配置 apps/web/.env.local。云端协作请自行配置 WSS 地址后使用 pnpm local。");
  }
  return { SUPABASE_URL: url, SUPABASE_ANON_KEY: key, COLLAB_HOST: "127.0.0.1", PORT: "1420" };
}

async function runLocal() {
  const dev = process.argv.includes("--dev");
  const env = { ...process.env, NODE_ENV: dev ? "development" : "production" };
  if (dev) delete env.ORGANIZE_LOCAL_BUILD;
  else env.ORGANIZE_LOCAL_BUILD = "1";
  const collab = process.argv.includes("--collab") ? localCollabConfig(web, env) : null;
  if (collab) {
    env.NEXT_PUBLIC_SUPABASE_URL = collab.SUPABASE_URL;
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY = collab.SUPABASE_ANON_KEY;
    env.NEXT_PUBLIC_COLLAB_WS_URL = `ws://${collab.COLLAB_HOST}:${collab.PORT}`;
  }
  const children = new Set();
  let stopping = false;
  const stop = () => {
    stopping = true;
    for (const child of children) child.kill("SIGTERM");
  };
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(signal, stop);

  const start = (args, options = {}) => {
    if (stopping) throw new Error("启动已取消。");
    const child = spawn(process.execPath, args, { cwd: web, stdio: "inherit", env, ...options });
    children.add(child);
    const done = new Promise((resolveRun, reject) => {
      child.on("error", reject);
      child.on("close", (code) => {
        children.delete(child);
        if (code === 0 || stopping) resolveRun();
        else reject(new Error("本地进程已停止，请检查上方输出。"));
      });
    });
    return { child, done };
  };

  async function prepareBuild() {
    const fingerprint = buildFingerprint(web, env);
    if (!currentBuild(web, fingerprint)) {
      const marker = join(web, ".next-local/local-build");
      rmSync(marker, { force: true });
      console.log("首次使用或代码、配置有变化，正在编译本机版…");
      await start(["scripts/gen-sw.mjs"]).done;
      await start([next, "build"]).done;
      if (stopping) return;
      if (buildFingerprint(web, env) !== fingerprint) {
        throw new Error("编译期间源码或配置发生变化，请重新启动。");
      }
      writeFileSync(marker, fingerprint);
    } else {
      console.log("本机版已是最新，跳过编译。");
    }
  }

  const release = dev ? null : lockLocalBuild(web);
  try {
    if (!dev) await prepareBuild();
    if (stopping || process.argv.includes("--build-only")) return;

    const command = dev ? ["dev", "--turbopack"] : ["start"];
    const serve = () => start([next, ...command, "-H", "127.0.0.1", "-p", env.PORT || "3000"]).done;
    if (!collab) return await serve();

    // 只在自己的 WebSocket 子进程确认监听成功后启动 Web，端口被占用时不误连别的服务。
    const ws = start(["--import", "tsx", "src/server.ts"], {
      cwd: resolve(web, "../collab-server"),
      env: { ...process.env, ...collab },
      stdio: ["ignore", "inherit", "inherit", "ipc"],
    });
    const ready = new Promise((accept) => ws.child.once("message", (msg) => accept(msg === "collab:ready")));
    if (await Promise.race([ready, ws.done])) await Promise.race([ws.done, serve()]);
  } finally {
    stop();
    release?.();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runLocal().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
