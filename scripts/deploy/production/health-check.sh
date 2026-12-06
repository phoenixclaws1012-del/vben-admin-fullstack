#!/usr/bin/env bash
# 生产健康检查：API、PostgreSQL、Redis、Nginx、磁盘。
# 退出码 0 表示全部正常；非 0 时输出失败项，供 cron / systemd 告警。
set -Eeuo pipefail

API_URL="${API_URL:-http://127.0.0.1:5320/api/health}"
DISK_LIMIT="${DISK_LIMIT:-85}"
FAILED=0

check() {
  local name="$1"
  shift
  if "$@" >/dev/null 2>&1; then
    echo "OK   $name"
  else
    echo "FAIL $name"
    FAILED=1
  fi
}

check "api" curl -fsS --max-time 5 "$API_URL"
check "nginx" systemctl is-active --quiet nginx
check "postgres" bash -c 'docker ps --format "{{.Names}}" | grep -q postgres'
check "redis" bash -c 'docker ps --format "{{.Names}}" | grep -q redis'

USED="$(df -P / | awk 'NR==2 {gsub(/%/,"",$5); print $5}')"
if (( USED >= DISK_LIMIT )); then
  echo "FAIL disk ${USED}% >= ${DISK_LIMIT}%"
  FAILED=1
else
  echo "OK   disk ${USED}%"
fi

exit "$FAILED"
