#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
VERSION="${VERSION:-$(date +%Y%m%d-%H%M%S)}"
RELEASE_DIR="$ROOT/release"
STAGE="$RELEASE_DIR/vben-2c2g-$VERSION"
OUT="$RELEASE_DIR/vben-2c2g-$VERSION.tar.gz"
SKIP_BUILD="false"

for arg in "$@"; do
  case "$arg" in
    --skip-build) SKIP_BUILD="true" ;;
    --version=*) VERSION="${arg#*=}"; STAGE="$RELEASE_DIR/vben-2c2g-$VERSION"; OUT="$RELEASE_DIR/vben-2c2g-$VERSION.tar.gz" ;;
    *) echo "未知参数: $arg" >&2; exit 1 ;;
  esac
done

cleanup() {
  rm -rf "$STAGE"
}
trap cleanup EXIT

if [[ "$SKIP_BUILD" != "true" ]]; then
  echo "==> 构建 contracts / api / web"
  pnpm --filter @vben/contracts build
  pnpm --filter @vben/api build
  # 同域部署默认走 /api；前后端不同域时用 VITE_GLOB_API_URL=https://api.example.com 覆盖
  VITE_GLOB_API_URL="${VITE_GLOB_API_URL:-/api}" pnpm --filter @vben/web-admin build
fi

rm -rf "$STAGE"
mkdir -p "$STAGE"

echo "==> 生成 API 生产依赖包"
pnpm --filter=@vben/api deploy --prod --legacy --ignore-scripts "$STAGE/api" >/dev/null

# 生产包只保留运行所需文件，源码和本地环境文件不进入发布包
rm -rf \
  "$STAGE/api/src" \
  "$STAGE/api/test" \
  "$STAGE/api/uploads" \
  "$STAGE/api/Dockerfile" \
  "$STAGE/api/README.md" \
  "$STAGE/api/nest-cli.json" \
  "$STAGE/api/tsconfig.json" \
  "$STAGE/api/tsconfig.build.json" \
  "$STAGE/api/.env" \
  "$STAGE/api/.env.local" \
  "$STAGE/api/.env.example"

echo "==> 复制前端静态文件"
mkdir -p "$STAGE/web"
cp -R "$ROOT/apps/web-admin/dist/." "$STAGE/web/"

echo "==> 复制服务器配置"
mkdir -p "$STAGE/deploy"
cp -R "$ROOT/scripts/deploy/2c2g/." "$STAGE/deploy/"

echo "$VERSION" > "$STAGE/VERSION"

echo "==> 生成校验和"
(
  cd "$STAGE"
  if command -v sha256sum >/dev/null 2>&1; then
    find . -type f ! -name SHA256SUMS -print0 | sort -z | xargs -0 sha256sum > SHA256SUMS
  else
    find . -type f ! -name SHA256SUMS -print0 | sort -z | xargs -0 shasum -a 256 > SHA256SUMS
  fi
)

echo "==> 打包"
mkdir -p "$RELEASE_DIR"
tar -czf "$OUT" -C "$RELEASE_DIR" "$(basename "$STAGE")"

echo "==> 生成压缩包校验和"
(
  cd "$RELEASE_DIR"
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum "$(basename "$OUT")" > "$(basename "$OUT").sha256"
  else
    shasum -a 256 "$(basename "$OUT")" > "$(basename "$OUT").sha256"
  fi
)

echo
echo "完成: $OUT"
echo "校验: $OUT.sha256"
echo "大小: $(du -h "$OUT" | awk '{print $1}')"
echo "上传后先核对压缩包 SHA256，再按 deploy/README.md 部署。"
