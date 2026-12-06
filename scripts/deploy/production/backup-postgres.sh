#!/usr/bin/env bash
# PostgreSQL 逻辑备份：自定义格式 + gzip，默认保留 7 天。
# 用法：ENV_FILE=/opt/vben/shared/api.env BACKUP_DIR=/opt/vben/backups ./backup-postgres.sh
set -Eeuo pipefail

ENV_FILE="${ENV_FILE:-/opt/vben/shared/api.env}"
BACKUP_DIR="${BACKUP_DIR:-/opt/vben/backups}"
RETENTION_DAYS="${RETENTION_DAYS:-7}"
COMPOSE_FILE="${COMPOSE_FILE:-/opt/vben/current/docker-compose.production.yml}"

[[ -r "$ENV_FILE" ]] || { echo "无法读取 $ENV_FILE" >&2; exit 1; }
set -a
# shellcheck disable=SC1090
source "$ENV_FILE"
set +a

mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"
STAMP="$(date +%Y%m%d-%H%M%S)"
OUT="${BACKUP_DIR}/vben_admin-${STAMP}.dump.gz"

docker compose -f "$COMPOSE_FILE" --env-file "$ENV_FILE" exec -T postgres \
  pg_dump -U "${DB_USER}" -d "${DB_NAME}" -Fc | gzip -9 > "$OUT"
chmod 600 "$OUT"
echo "备份完成：$OUT ($(du -h "$OUT" | cut -f1))"

find "$BACKUP_DIR" -maxdepth 1 -type f -name 'vben_admin-*.dump.gz' \
  -mtime "+${RETENTION_DAYS}" -print -delete
