# @vben/api

Vben 全栈仓库的 NestJS 后端，和 `apps/web-admin`、`packages/contracts` 一起组成 pnpm + Turborepo monorepo。

## 目录

```
src/
  common/        # 响应包装、异常过滤、分页 DTO、装饰器
  config/        # Joi 环境变量校验
  database/      # TypeORM DataSource、migration、启动迁移脚本
  modules/       # auth/users/roles/depts/menu/dict/timezone/health/misc
  redis/         # Redis 连接
  seed/          # 初始化数据
test/            # Jest e2e
```

## 常用命令

```bash
pnpm dev:api            # nest start --watch
pnpm build:server       # nest build
pnpm -F @vben/api test  # 单元测试
pnpm -F @vben/api test:e2e
```

Swagger: `http://localhost:5320/api/docs`
健康检查: `http://localhost:5320/api/health`

## 数据库迁移

开发环境默认 `DB_SYNCHRONIZE=true`，启动即同步表结构。生产环境应关闭同步，用 migration 管理：

```bash
pnpm -F @vben/api migration:generate src/database/migrations/YourChange
pnpm -F @vben/api migration:run
pnpm -F @vben/api migration:revert
pnpm -F @vben/api migration:show
```

初始 schema 在 `src/database/migrations/1796554214154-InitialSchema.ts`。

## Docker

仓库根目录：

```bash
docker compose up -d postgres redis
docker compose up -d api
```

`api` 容器启动时会先跑 `dist/database/run-migrations.js`，再启动 `dist/main.js`；容器内 `DB_SYNCHRONIZE=false`。
