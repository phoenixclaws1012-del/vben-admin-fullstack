#!/usr/bin/env bash
# 生成生产环境专用凭据，写入 .env.production（权限 600）。
# 不会覆盖已存在的文件；需要轮换时先备份并显式 --force。
set -Eeuo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
OUT="${ROOT_DIR}/.env.production"
FORCE="${1:-}"

if [[ -f "$OUT" && "$FORCE" != "--force" ]]; then
  echo "已存在 $OUT；如需重新生成请先备份，再执行 $0 --force" >&2
  exit 1
fi

umask 077
random() { openssl rand -base64 48 | tr -dc 'A-Za-z0-9' | head -c 32; }
DB_PASSWORD="$(random)"
REDIS_PASSWORD="$(random)"
JWT_ACCESS_SECRET="$(openssl rand -base64 48)"
JWT_REFRESH_SECRET="$(openssl rand -base64 48)"

cat > "$OUT" <<ENV
# 生产环境变量：由 generate-credentials.sh 生成，禁止提交到 Git
NODE_ENV=production
PORT=5320
HOST=127.0.0.1
PUBLIC_BASE_URL=https://admin.example.com
CORS_ORIGIN=https://admin.example.com
TRUST_PROXY=true
COOKIE_SECURE=true
SWAGGER_ENABLED=false

DB_HOST=127.0.0.1
DB_PORT=55432
DB_USER=vben
DB_PASSWORD=${DB_PASSWORD}
DB_NAME=vben_admin
DB_SYNCHRONIZE=false

REDIS_HOST=127.0.0.1
REDIS_PORT=56379
REDIS_PASSWORD=${REDIS_PASSWORD}

JWT_ACCESS_SECRET=${JWT_ACCESS_SECRET}
JWT_REFRESH_SECRET=${JWT_REFRESH_SECRET}
JWT_ACCESS_EXPIRES=2h
JWT_REFRESH_EXPIRES=7d

LOG_RETENTION_DAYS=180
ENV
chmod 600 "$OUT"
echo "已生成 $OUT（权限 600）。请把 PUBLIC_BASE_URL / CORS_ORIGIN 改成真实域名后再部署。" >&2
