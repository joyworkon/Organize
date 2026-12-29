#!/usr/bin/env bash
# Organize 一键启动脚本（macOS Finder 双击执行）
# 做的事：检查 Docker → 起 Supabase → 写好 .env.local → 本机版 Web → 打开浏览器
set -uo pipefail
export PATH="$HOME/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"

# ── 让双击时能在 Finder 所在目录运行（macOS 双击 cwd 是 $HOME）──
cd "$(dirname "${BASH_SOURCE[0]}")" || exit 1

# ── 彩色输出 ──
c_reset="\033[0m"; c_cyan="\033[36m"; c_green="\033[32m"; c_yellow="\033[33m"; c_red="\033[31m"
log()  { echo -e "${c_cyan}▶ $*${c_reset}"; }
ok()   { echo -e "${c_green}✓ $*${c_reset}"; }
warn() { echo -e "${c_yellow}⚠ $*${c_reset}"; }
err()  { echo -e "${c_red}✗ $*${c_reset}"; }

# ── 关闭窗口即终止所有子进程（双击体验：关窗口=全停）──
cleanup() {
  if [[ -n "${WEB_PID:-}" ]]; then
    kill "$WEB_PID" 2>/dev/null || true
    wait "$WEB_PID" 2>/dev/null || true
  fi
  [[ -z "${OUT:-}" ]] || rm -f "$OUT"
}
trap cleanup EXIT
trap 'exit 130' INT TERM HUP

# ── 0. 检查工具链 ──
command -v pnpm     >/dev/null || { err "未找到 pnpm。请先安装：brew install pnpm"; read -n1 -r -p "按任意键关闭…"; exit 1; }
command -v node >/dev/null || { err "请先安装 Node 22.12 或更新版本"; exit 1; }

# ── 1. Docker：没开就自动打开并等待 ──
log "检查 Docker…"
if ! docker info >/dev/null 2>&1; then
  if [[ -x "/Applications/Docker.app" ]]; then
    warn "Docker 未运行，正在打开 Docker Desktop…"
    open -a Docker
    # 最长等 90 秒
    for i in {1..90}; do
      docker info >/dev/null 2>&1 && break
      sleep 1
      printf "\r  等待 Docker 启动… %2ds/90s" "$i"
    done
    echo
    docker info >/dev/null 2>&1 || { err "Docker 90 秒内未就绪，请手动打开 Docker 后重试。"; read -n1 -r -p "按任意键关闭…"; exit 1; }
  else
    err "未检测到 Docker。请先安装 Docker Desktop: https://docker.com"
    read -n1 -r -p "按任意键关闭…"; exit 1
  fi
fi
ok "Docker 就绪"

# ── 2. Supabase：没起就 start ──
log "检查 Supabase…"
if command -v supabase >/dev/null; then
  if ! supabase status >/dev/null 2>&1; then
    warn "Supabase 未运行，正在启动（首次约 1–2 分钟）…"
    supabase start || { err "Supabase 启动失败。"; exit 1; }
  fi
elif [[ ! -f apps/web/.env.local ]] || ! curl -fsS --max-time 3 http://127.0.0.1:54321/auth/v1/health >/dev/null; then
  err "本地 Supabase 尚未就绪，请先安装 CLI：brew install supabase/tap/supabase"
  exit 1
fi
ok "Supabase 已在运行"

# ── 3. .env.local：不存在则用本地默认 anon key 生成 ──
ENV_FILE="apps/web/.env.local"
if [[ ! -f "$ENV_FILE" ]]; then
  warn "$ENV_FILE 不存在，正在用本地默认值生成…"
  ANON_KEY="$(supabase status -o json | node -p 'JSON.parse(require("fs").readFileSync(0,"utf8")).ANON_KEY')" || exit 1
  [[ "$ANON_KEY" == eyJ* ]] || { err "未能读取 JWT 格式的本地 anon key"; exit 1; }
  {
    echo "NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321"
    echo "NEXT_PUBLIC_SUPABASE_ANON_KEY=$ANON_KEY"
  } > "$ENV_FILE"
  ok "已生成 $ENV_FILE"
else
  ok "$ENV_FILE 已存在"
fi

# ── 4. 依赖：node_modules 不在就装 ──
if [[ ! -d "node_modules" ]]; then
  log "安装依赖（pnpm install）…"
  pnpm install || { err "依赖安装失败。"; read -n1 -r -p "按任意键关闭…"; exit 1; }
fi

# ── 5. 启动本机版。首次编译可能超过一分钟，之后按源码和环境的指纹复用 ──
PORT=3000
while lsof -nP -iTCP:"$PORT" -sTCP:LISTEN >/dev/null 2>&1; do
  PORT=$((PORT + 1))
done
URL="http://localhost:$PORT"
log "准备本机版（首次或代码更新后需要编译，日常启动直接复用）…"
OUT="$(mktemp -t organize-local)" || exit 1
PORT="$PORT" node apps/web/scripts/local-web.mjs "$@" >"$OUT" 2>&1 &
WEB_PID=$!
until grep -q 'Ready in' "$OUT" && curl -fsS --max-time 3 -o /dev/null "$URL"; do
  if ! kill -0 "$WEB_PID" 2>/dev/null; then
    err "Web 启动失败"
    tail -30 "$OUT"
    read -n1 -r -p "按任意键关闭…"
    exit 1
  fi
  sleep 1
done
ok "本机版已就绪，正在打开 $URL"
open "$URL"
echo "关闭窗口即可停止本次 Web 服务。Supabase 保留在后台。"
wait "$WEB_PID"
