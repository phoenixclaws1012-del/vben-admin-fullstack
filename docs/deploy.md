# 生产部署说明

> 适用：`apps/api`（NestJS + TypeORM + PostgreSQL + Redis）与 `apps/web-admin`（Vben Admin 5）
> 目标：避免默认密钥、默认密码、自动同步表结构和开放 Swagger 被带到生产环境

## 1. 生产配置清单

复制 `apps/api/.env.production.example` 为 `apps/api/.env`（2C2G 发布包则配置为 `/opt/vben/shared/api.env`），逐项替换。生产启动时会校验以下配置，不满足会直接启动失败：

| 变量 | 生产要求 | 说明 |
| --- | --- | --- |
| `NODE_ENV` | `production` | 关闭开发默认行为 |
| `CORS_ORIGIN` | 必填，逗号分隔，不能为 `*` | 例如 `http://<服务器IP>` 或 `https://admin.example.com` |
| `SWAGGER_ENABLED` | 建议 `false` | 不配置时生产默认关闭 |
| `COOKIE_SECURE` | 正式环境 `true`；IP 演示可 `false` | refresh token 仅 HTTPS 传输；HTTP 演示要接受明文传输风险 |
| `TRUST_PROXY` | 网关后设为 `true` | 用 `X-Forwarded-For` 记录真实 IP；直连时保持 `false` |
| `DB_SYNCHRONIZE` | 必须 `false` | 生产禁止自动改表 |
| `DB_PASSWORD` | 至少 12 位，不能是 `vben123456` | 使用密码管理器生成 |
| `REDIS_PASSWORD` | 至少 8 位，不能是 `vben123456` | 不要把 Redis 暴露公网 |
| `JWT_ACCESS_SECRET` | 至少 32 位，不能是默认值 | 与 refresh 密钥不同 |
| `JWT_REFRESH_SECRET` | 至少 32 位，不能是默认值 | 与 access 密钥不同 |
| `LOG_RETENTION_DAYS` | 建议 180，`0` 表示不清理 | 定时清理操作日志 |

生成密钥示例：

```bash
openssl rand -base64 48
openssl rand -base64 48
```

启动时还会拒绝包含 `CHANGE_ME` 的占位值，并要求 access/refresh 两个 JWT 密钥不相同。

## 2. 2C2G 单机 + 手动上传产物

当前选型：2 核 2G 单机，构建在本地/CI 完成，服务器只解压和启动，不在服务器上执行 `pnpm build`。

演示环境拓扑：

- 一台服务器跑 Nginx、Node API、PostgreSQL、Redis；
- Nginx 监听 80，作为唯一入口，静态前端和 `/api/` 反代都在这里；
- 直接用 `http://<服务器IP>/` 访问，不使用域名和 HTTPS；
- 只开放 22/80，5320、5432、6379 只监听本机或绑定 `127.0.0.1`；
- 环境变量使用 `deploy/demo-api.env.example`，其中 `COOKIE_SECURE=false` 仅适用于 HTTP 演示。

```bash
# 本地/CI
pnpm package:2c2g

# 上传 release/vben-2c2g-<版本>.tar.gz 到服务器
# 服务器按包内 deploy/README.md 解压、配置、迁移、启动
```

发布包包含：

- `api/`：`dist`、生产 `node_modules`、`package.json`、`.env.production.example`
- `web/`：前端静态文件
- `deploy/`：Nginx、systemd、PostgreSQL、Redis 配置，以及 `demo-api.env.example`
- `SHA256SUMS`：上传后先校验

发布包不包含真实 `.env`；`api/` 下只保留 `.env.production.example`，演示环境模板在 `deploy/demo-api.env.example`。

服务器详细步骤见 `scripts/deploy/2c2g/README.md`。核心约束：

- 不在 2C2G 服务器上安装构建依赖或执行 `pnpm build`；
- API 单进程运行，`--max-old-space-size=512`，systemd `MemoryMax=768M`；
- PostgreSQL `shared_buffers=128MB`，Redis `maxmemory=128mb`，并加 2G swap；
- 日志保留先设 30–90 天；
- 先执行迁移（`systemctl start vben-api-migrate` 或 `node dist/database/run-migrations.js`），再启动 `vben-api`。

## 3. 服务器首次部署命令

生产环境不要依赖 `DB_SYNCHRONIZE=true` 建表。当前按 2C2G + 手动上传产物执行：

```bash
# 1. 构建机：打包
pnpm package:2c2g

# 2. 上传 release/vben-2c2g-<版本>.tar.gz 到服务器

# 3. 服务器：解压到 /opt/vben/releases，切换 /opt/vben/current
#    详细命令见 scripts/deploy/2c2g/README.md

# 4. 服务器：执行迁移（使用已编译的 dist，不需要源码和 tsx）
cd /opt/vben/current/api
node dist/database/run-migrations.js

# 5. 启动 API；首次启动时 SeedService 会在空表写入种子数据
systemctl start vben-api

# 6. Nginx 托管 /opt/vben/current/web，/api 反代到 127.0.0.1:5320
```

注意：

- **空库也必须先跑迁移，再启动 API**。SeedService 只负责写种子数据，不负责建表。
- 服务器上不需要 `pnpm install`、`pnpm build` 或 `tsx`；发布包已带生产 `node_modules` 和编译后的迁移。
- 如果使用容器编排，把迁移放在独立 init job，成功后再启动 API。

## 4. 反向代理与 Cookie

演示环境直接同域 + IP 访问：

- 前端：`http://<服务器IP>/`
- API：`http://<服务器IP>/api`（Nginx 反向代理到 `127.0.0.1:5320`）
- `CORS_ORIGIN`、`PUBLIC_BASE_URL` 都填 `http://<服务器IP>`，不要带结尾斜杠

正式环境建议改成域名 + HTTPS：

- 前端：`https://admin.example.com`
- API：`https://admin.example.com/api`

`pnpm package:2c2g` 默认把前端 `VITE_GLOB_API_URL` 设为 `/api`。如果 API 使用独立域名，打包时覆盖：

```bash
VITE_GLOB_API_URL=https://api.example.com pnpm package:2c2g
```

同时把该域名加入 `CORS_ORIGIN`，并按跨域要求调整 Cookie。

如果前后端不同域：

- `CORS_ORIGIN` 必须包含前端完整 Origin（协议 + 域名 + 端口）；
- 前端请求需要带 `withCredentials`；
- Cookie 的 `SameSite` 当前为 `lax`，跨站部署可能需要调整为 `none` 并确保 HTTPS；
- 正式 HTTPS 环境必须设置 `COOKIE_SECURE=true`；IP + HTTP 演示只能临时设为 `false`，不要用于公开访问。
- 如果 API 在 Nginx、负载均衡或云网关后，设置 `TRUST_PROXY=true`，并确保网关覆盖而不是透传客户端伪造的 `X-Forwarded-For`。

## 5. Swagger 与安全头

- `SWAGGER_ENABLED=false` 时不会注册 `/api/docs`，也不会为了 Swagger 关闭 CSP。
- 开发环境默认开启 Swagger；生产未配置时默认关闭。
- 如果生产确实需要 Swagger，建议加独立域名、Basic Auth 或仅内网访问，不要直接暴露公网。

## 6. 操作日志保留

- `LOG_RETENTION_DAYS` 默认 180 天。
- API 启动 30 秒后执行一次清理，之后每 24 小时执行一次。
- 清理范围是 `create_time < 当前时间 - 保留天数` 的日志。
- 设为 `0` 关闭自动清理；关闭后需要自行做归档和容量监控。
- 清理动作本身不写操作日志，避免清理日志产生新日志。

## 7. 上线检查清单

- [ ] `NODE_ENV=production`
- [ ] `DB_SYNCHRONIZE=false`
- [ ] 数据库、Redis、JWT 密钥全部替换，且未提交到 git
- [ ] `CORS_ORIGIN` 是明确域名或 IP，不是 `*`
- [ ] `SWAGGER_ENABLED=false` 或已加访问保护
- [ ] 正式环境 `COOKIE_SECURE=true` 且全站 HTTPS；IP 演示确认为 `false` 且仅内网访问
- [ ] 已执行迁移（`migration:run` 或 `node dist/database/run-migrations.js`），并确认 `migrations` 表记录正确
- [ ] 已修改种子账号默认密码 `123456`
- [ ] 已配置数据库备份与日志保留
- [ ] 已确认 `sys_log`、`sys_user` 等表磁盘容量
- [ ] 已做一次登录、改密、用户 CRUD、日志查询的冒烟测试

## 8. 回滚

1. 停止 API，保留当前版本发布包。
2. 把 `/opt/vben/current` 切回上一个版本目录，重启 API。
3. 数据库迁移优先使用向前兼容变更；发布包不带源码和 `tsx`，服务器不执行 `migration:revert`。确需回滚迁移时，在构建机连接备份库/目标库执行，并先备份。
4. 回滚后重新执行冒烟测试，重点检查登录、权限码、数据范围。

## 9. 需要你确认 / 提供的信息

以下内容无法由代码单方面决定，部署前需要你补充：

- 演示服务器 IP（或生产前端域名、API 域名），用于 `CORS_ORIGIN`、`PUBLIC_BASE_URL`
- PostgreSQL / Redis 的实际地址、端口、账号、密码
- 服务器操作系统与 init 系统（当前方案默认 Ubuntu 22.04 + systemd）
- 是否已有 Nginx、PostgreSQL、Redis，版本分别是多少
- TLS 证书由谁签发、由哪层终止 HTTPS（纯 IP 演示可暂不配置）
- 操作日志保留天数（演示默认 30 天，正式默认 180 天）
- 是否保留 Swagger，以及访问控制方式
- 种子账号 `vben/admin/jack` 的生产密码策略：首次登录强制改密，还是直接禁用演示账号
- 数据库备份频率、保留周期、恢复演练责任人
