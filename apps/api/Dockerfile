# syntax=docker/dockerfile:1

FROM node:22-alpine AS builder
RUN corepack enable
ENV CI=true
WORKDIR /repo

COPY . .
RUN pnpm install --frozen-lockfile
RUN pnpm --filter @vben/contracts build \
  && pnpm --filter @vben/api build \
  && pnpm --filter @vben/api deploy --prod --legacy /out

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=5320
# 容器内必须监听所有网卡，端口映射才能生效
ENV HOST=0.0.0.0

COPY --from=builder /out ./

EXPOSE 5320
CMD ["sh", "-c", "node dist/database/run-migrations.js && node dist/main.js"]
