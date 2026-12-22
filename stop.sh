#!/usr/bin/env bash
# ResuMate 生产服务脚本：停止 / 查看运行状态
#
# 用法：
#   ./stop.sh           停止服务（systemd 单元 nb-resume，或 nohup 后台进程）
#   ./stop.sh --status  查看运行状态（systemd 服务状态 / MainPID / 端口 / 健康检查；服务器上是 systemd 服务，不是容器）
#   ./stop.sh --help
set -euo pipefail
cd "$(dirname "$0")"

SERVICE=nb-resume
RUN_DIR=.run
PID_FILE="$RUN_DIR/$SERVICE.pid"
META_FILE="$RUN_DIR/$SERVICE.meta"

MODE="${1:-}"
case "$MODE" in
  ""|--status) ;;
  -h|--help) sed -n '2,8p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
  *) echo "未知参数：$MODE（用法：./stop.sh [--status]）" >&2; exit 2 ;;
esac

if command -v systemctl >/dev/null 2>&1 && systemctl list-unit-files "$SERVICE.service" --no-legend 2>/dev/null | grep -q "^$SERVICE.service"; then
  SYSTEMD=1
else
  SYSTEMD=0
fi

unit_env() { systemctl show "$SERVICE" -p Environment --value 2>/dev/null | tr ' ' '\n' | sed -n "s/^$1=//p" | head -1; }
meta_get() { sed -n "s/^$1=//p" "$META_FILE" 2>/dev/null | head -1; }
health() { curl -fsS -m 3 "http://127.0.0.1:${1}${2}/api/health" 2>/dev/null; }

if [ "$MODE" = "--status" ]; then
  if [ "$SYSTEMD" = 1 ]; then
    echo "运行方式：systemd 单元 ${SERVICE}.service（服务器部署，非容器）"
    state="$(systemctl is-active "$SERVICE" 2>/dev/null || true)"
    enabled="$(systemctl is-enabled "$SERVICE" 2>/dev/null || true)"
    pid="$(systemctl show "$SERVICE" -p MainPID --value 2>/dev/null || true)"
    since="$(systemctl show "$SERVICE" -p ActiveEnterTimestamp --value 2>/dev/null || true)"
    port="$(unit_env PORT)"; port="${port:-3000}"
    base="$(unit_env NEXT_PUBLIC_BASE_PATH)"
    printf '状态：%s（开机自启：%s）\nMainPID：%s\n端口：127.0.0.1:%s（basePath=%s）\n' "$state" "$enabled" "$pid" "$port" "${base:-/}"
    [ -n "$since" ] && echo "启动时间：$since"
    if out="$(health "$port" "$base")"; then echo "健康检查：OK  $out"; else echo "健康检查：不可用（服务未运行或端口无响应）"; fi
    echo "--- 最近日志 ---"
    journalctl -u "$SERVICE" -n 5 --no-pager 2>/dev/null | tail -n 5 || true
    exit 0
  fi

  if [ -f "$PID_FILE" ] && kill -0 "$(cat "$PID_FILE")" 2>/dev/null; then
    pid="$(cat "$PID_FILE")"
    port="$(meta_get PORT)"; port="${port:-3000}"
    host="$(meta_get HOST)"; host="${host:-127.0.0.1}"
    base="$(meta_get BASE_PATH)"
    echo "运行方式：nohup 后台进程（无 systemd 单元）"
    echo "状态：运行中"
    echo "PID：$pid"
    echo "端口：http://${host}:${port}${base:-/}"
    if out="$(health "$port" "$base")"; then echo "健康检查：OK  $out"; else echo "健康检查：不可用"; fi
    exit 0
  fi

  rm -f "$PID_FILE"
  echo "未运行（没有 systemd 单元 ${SERVICE}.service，也没有有效的 PID 文件）"
  exit 0
fi

# ---------------- 停止 ----------------
if [ "$SYSTEMD" = 1 ]; then
  [ "$(id -u)" = 0 ] || { echo "systemd 模式需要 root（systemctl stop $SERVICE）" >&2; exit 1; }
  systemctl stop "$SERVICE"
  if systemctl is-active --quiet "$SERVICE"; then
    echo "停止失败：$SERVICE 仍在运行" >&2
    exit 1
  fi
  echo "已停止（systemd 单元 $SERVICE）"
  exit 0
fi

if [ -f "$PID_FILE" ]; then
  pid="$(cat "$PID_FILE")"
  if kill -0 "$pid" 2>/dev/null; then
    kill "$pid" 2>/dev/null || true
    for _ in $(seq 1 20); do kill -0 "$pid" 2>/dev/null || break; sleep 0.5; done
    if kill -0 "$pid" 2>/dev/null; then kill -9 "$pid" 2>/dev/null || true; fi
    echo "已停止（PID $pid）"
  else
    echo "进程已不存在（清理过期的 PID 文件 $PID_FILE）"
  fi
  rm -f "$PID_FILE" "$META_FILE"
else
  echo "没有在运行（未找到 PID 文件 $PID_FILE）"
fi
