#!/usr/bin/env bash
# ResuMate 生产服务脚本：启动 / 构建并启动
#
# 用法：
#   ./start.sh            仅启动已有构建（不构建）
#   ./start.sh --build    先构建再启动（npm ci --ignore-scripts → next build → 组装 standalone）
#   ./start.sh --help
#
# 运行方式自动判断：
#   - 部署服务器：存在 systemd 单元 nb-resume 时交给 systemctl 管理（端口 / 子路径 / 数据目录 / Chrome 路径都在单元里）。
#     注意：线上 121.199.58.143 只有 1.6GB 内存，`--build` 在这台机器上会因 swap 极慢（15 分钟以上）——
#     线上更新请在本地构建后上传产物（见 /data/nb-resume/deploy/deploy.sh）；这里的 --build 面向本地 / 构建机。
#   - 其它环境（没有 systemd 单元，例如本地 git-bash）：用 nohup 后台运行 .next/standalone/server.js，
#     PID 写 .run/nb-resume.pid，日志写 .run/nb-resume.log。
#     可用环境变量：BIND_HOST（默认 127.0.0.1）、PORT（默认 3000）、NEXT_PUBLIC_BASE_PATH（默认空＝根路径，
#     构建与运行必须一致）；数据库与项目密钥默认用仓库 data/ 目录。
set -euo pipefail
cd "$(dirname "$0")"

SERVICE=nb-resume
RUN_DIR=.run
PID_FILE="$RUN_DIR/$SERVICE.pid"
LOG_FILE="$RUN_DIR/$SERVICE.log"
META_FILE="$RUN_DIR/$SERVICE.meta"

BUILD=0
case "${1:-}" in
  --build) BUILD=1 ;;
  "") ;;
  -h|--help) sed -n '2,17p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
  *) echo "未知参数：$1（用法：./start.sh [--build]）" >&2; exit 2 ;;
esac

if command -v systemctl >/dev/null 2>&1 && systemctl list-unit-files "$SERVICE.service" --no-legend 2>/dev/null | grep -q "^$SERVICE.service"; then
  SYSTEMD=1
else
  SYSTEMD=0
fi

unit_env() { # 读取 systemd 单元 Environment= 里的某个变量
  systemctl show "$SERVICE" -p Environment --value 2>/dev/null | tr ' ' '\n' | sed -n "s/^$1=//p" | head -1
}

build() { # 构建 + 把 .next/static 与 db/migrations 组装进 standalone（next build 不会自动带）
  command -v npm >/dev/null 2>&1 || { echo "找不到 npm，请先安装 Node.js 20+" >&2; exit 1; }
  if [ ! -d node_modules ]; then
    echo "==> 安装依赖：npm ci --ignore-scripts"
    npm ci --ignore-scripts
  fi
  echo "==> 构建：npm run build（NEXT_PUBLIC_BASE_PATH=${NEXT_PUBLIC_BASE_PATH:-}）"
  NEXT_PUBLIC_BASE_PATH="${NEXT_PUBLIC_BASE_PATH:-}" NEXT_TELEMETRY_DISABLED=1 npm run build
  [ -f .next/standalone/server.js ] || { echo "构建未产出 .next/standalone/server.js" >&2; exit 1; }
  rm -rf .next/standalone/.next/static .next/standalone/db/migrations .next/standalone/public
  mkdir -p .next/standalone/.next .next/standalone/db
  cp -R .next/static .next/standalone/.next/static
  cp -R db/migrations .next/standalone/db/migrations
  # 静态资源（预设校徽等）：standalone 不会自动带上 public/，需要手动拷贝
  if [ -d public ]; then cp -R public .next/standalone/public; fi
}

if [ "$SYSTEMD" = 1 ]; then
  # ---------------- systemd 部署（服务器，非容器） ----------------
  [ "$(id -u)" = 0 ] || { echo "systemd 模式需要 root（systemctl start/restart $SERVICE）" >&2; exit 1; }
  if [ "$BUILD" = 1 ]; then
    # 单元里已有 NEXT_PUBLIC_BASE_PATH，构建沿用其值；重建会清掉 .next/standalone/data 软链，需要恢复
    export NEXT_PUBLIC_BASE_PATH="${NEXT_PUBLIC_BASE_PATH:-$(unit_env NEXT_PUBLIC_BASE_PATH)}"
    build
    db="$(unit_env DATABASE_PATH)"
    if [ -n "$db" ]; then
      mkdir -p "$(dirname "$db")"
      ln -sfn "$(dirname "$db")" .next/standalone/data
    fi
    ACTION=restart
  else
    ACTION=start
  fi
  echo "==> systemctl $ACTION $SERVICE"
  systemctl "$ACTION" "$SERVICE"
  systemctl is-active --quiet "$SERVICE" || { echo "启动失败，最近日志：" >&2; journalctl -u "$SERVICE" -n 20 --no-pager >&2; exit 1; }
  port="$(unit_env PORT)"; port="${port:-3000}"
  base="$(unit_env NEXT_PUBLIC_BASE_PATH)"
  # 等服务开始监听（小内存机器冷启动 + 首次迁移可能要 3~5 秒）
  ok=0
  for _ in $(seq 1 40); do
    if out="$(curl -fsS -m 2 "http://127.0.0.1:${port}${base}/api/health" 2>/dev/null)"; then ok=1; break; fi
    systemctl is-active --quiet "$SERVICE" || break
    sleep 0.5
  done
  printf '已启动（systemd 单元 %s，端口 %s）\n' "$SERVICE" "$port"
  systemctl show "$SERVICE" -p MainPID --value | sed 's/^/MainPID: /'
  if [ "$ok" = 1 ]; then
    echo "健康检查：OK  $out"
  else
    echo "健康检查：失败（查看 journalctl -u $SERVICE -n 30）" >&2
    journalctl -u "$SERVICE" -n 10 --no-pager >&2
    exit 1
  fi
  exit 0
fi

# ---------------- 非 systemd 环境：nohup 后台进程 ----------------
HOST="${BIND_HOST:-127.0.0.1}"
PORT="${PORT:-3000}"
export NEXT_PUBLIC_BASE_PATH="${NEXT_PUBLIC_BASE_PATH:-}"
if [ "$BUILD" = 1 ]; then build; fi
[ -f .next/standalone/server.js ] || { echo "未找到构建产物 .next/standalone/server.js：请先运行 ./start.sh --build" >&2; exit 1; }
if [ -f "$PID_FILE" ] && kill -0 "$(cat "$PID_FILE")" 2>/dev/null; then
  echo "已在运行（PID $(cat "$PID_FILE")）；查看状态用 ./stop.sh --status"
  exit 0
fi
mkdir -p "$RUN_DIR"
ROOT="$(pwd)"
NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT="$PORT" HOSTNAME="$HOST" \
  DATABASE_PATH="${DATABASE_PATH:-$ROOT/data/resumes.db}" \
  AUTH_KEY_PATH="${AUTH_KEY_PATH:-$ROOT/data/auth-key.json}" \
  nohup node .next/standalone/server.js > "$LOG_FILE" 2>&1 &
echo $! > "$PID_FILE"
printf 'PORT=%s\nHOST=%s\nBASE_PATH=%s\n' "$PORT" "$HOST" "$NEXT_PUBLIC_BASE_PATH" > "$META_FILE"

for _ in $(seq 1 60); do
  if curl -fsS -m 2 "http://127.0.0.1:${PORT}${NEXT_PUBLIC_BASE_PATH}/api/health" >/dev/null 2>&1; then
    echo "已启动：http://${HOST}:${PORT}${NEXT_PUBLIC_BASE_PATH:-/}  （PID $(cat "$PID_FILE")，日志 $LOG_FILE）"
    exit 0
  fi
  kill -0 "$(cat "$PID_FILE")" 2>/dev/null || { echo "启动失败，日志（$LOG_FILE）：" >&2; tail -n 20 "$LOG_FILE" >&2; exit 1; }
  sleep 0.5
done
echo "等待健康检查超时，日志（$LOG_FILE）：" >&2
tail -n 20 "$LOG_FILE" >&2
exit 1
