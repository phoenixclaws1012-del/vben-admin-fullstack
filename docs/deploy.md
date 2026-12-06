# 生产部署说明

> 适用：`apps/api`（NestJS + TypeORM + PostgreSQL + Redis）与 `apps/web-admin`（Vben Admin 5）
> 目标：避免默认密钥、默认密码、自动同步表结构和开放 Swagger 被带到生产环境

## 1. 生产配置清单

复制 `apps/api/.env.production.example` 为 `apps/api/.env`，逐项替换。生产启动时会校验以下配置，不满足会直接启动失败：

| 变量 | 生产要求 | 说明 |
| --- | --- | --- |
| `NODE_ENV` | `production` | 关闭开发默认行为 |
| `CORS_ORIGIN` | 必填，逗号分隔，不能为 `*` | 例如 `https://admin.example.com` |
| `SWAGGER_ENABLED` | 建议 `false` | 不配置时生产默认关闭 |
| `COOKIE_SECURE` | 建议 `true` | refresh token 仅 HTTPS 传输 |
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

## 2. 首次部署顺序

生产环境不要依赖 `DB_SYNCHRONIZE=true` 建表，按以下顺序执行：

```bash
# 1. 安装依赖并构建
pnpm install --frozen-lockfile
pnpm --filter @vben/contracts build
pnpm --filter @vben/api build
pnpm --filter @vben/web-admin build

# 2. 确认数据库为空或已备份
# 3. 执行迁移（会自动按时间顺序执行全部未执行迁移）
pnpm --filter @vben/api migration:run

# 4. 启动 API；首次启动时 SeedService 会在空表写入种子数据
pnpm --filter @vben/api start:prod

# 5. 部署前端静态文件，反向代理 /api 到 API 端口
```

注意：

- **空库也必须先跑迁移，再启动 API**。SeedService 只负责写种子数据，不负责建表。
- 迁移完成后再启动 API，避免 SeedService 在缺表时启动失败。
- 如果使用容器编排，把 `migration:run` 放在独立的 init job，成功后再滚动启动 API。

## 3. 反向代理与 Cookie

前端和 API 建议同域部署：

- 前端：`https://admin.example.com`
- API：`https://admin.example.com/api`（反向代理到 `127.0.0.1:5320`）

如果前后端不同域：

- `CORS_ORIGIN` 必须包含前端完整 Origin（协议 + 域名 + 端口）；
- 前端请求需要带 `withCredentials`；
- Cookie 的 `SameSite` 当前为 `lax`，跨站部署可能需要调整为 `none` 并确保 HTTPS；
- 生产必须设置 `COOKIE_SECURE=true`。
- 如果 API 在 Nginx、负载均衡或云网关后，设置 `TRUST_PROXY=true`，并确保网关覆盖而不是透传客户端伪造的 `X-Forwarded-For`。

## 4. Swagger 与安全头

- `SWAGGER_ENABLED=false` 时不会注册 `/api/docs`，也不会为了 Swagger 关闭 CSP。
- 开发环境默认开启 Swagger；生产未配置时默认关闭。
- 如果生产确实需要 Swagger，建议加独立域名、Basic Auth 或仅内网访问，不要直接暴露公网。

## 5. 操作日志保留

- `LOG_RETENTION_DAYS` 默认 180 天。
- API 启动 30 秒后执行一次清理，之后每 24 小时执行一次。
- 清理范围是 `create_time < 当前时间 - 保留天数` 的日志。
- 设为 `0` 关闭自动清理；关闭后需要自行做归档和容量监控。
- 清理动作本身不写操作日志，避免清理日志产生新日志。

## 6. 上线检查清单

- [ ] `NODE_ENV=production`
- [ ] `DB_SYNCHRONIZE=false`
- [ ] 数据库、Redis、JWT 密钥全部替换，且未提交到 git
- [ ] `CORS_ORIGIN` 是明确域名，不是 `*`
- [ ] `SWAGGER_ENABLED=false` 或已加访问保护
- [ ] `COOKIE_SECURE=true`，全站 HTTPS
- [ ] 已执行 `migration:run`，并确认 `migrations` 表记录正确
- [ ] 已修改种子账号默认密码 `123456`
- [ ] 已配置数据库备份与日志保留
- [ ] 已确认 `sys_log`、`sys_user` 等表磁盘容量
- [ ] 已做一次登录、改密、用户 CRUD、日志查询的冒烟测试

## 7. 回滚

1. 停止 API 滚动发布，保留当前版本镜像/构建产物。
2. 代码回滚到上一个 tag。
3. 数据库迁移优先使用向前兼容变更；如果必须回滚迁移，先备份，再执行 `migration:revert`，一次只回滚一个迁移。
4. 回滚后重新执行冒烟测试，重点检查登录、权限码、数据范围。

## 8. 需要你确认 / 提供的信息

以下内容无法由代码单方面决定，部署前需要你补充：

- 生产前端域名、API 域名（用于 `CORS_ORIGIN`、`PUBLIC_BASE_URL`）
- PostgreSQL / Redis 的实际地址、端口、账号、密码
- 部署方式：Docker Compose、Kubernetes、systemd、PM2 或云平台
- TLS 证书由谁签发、由哪层终止 HTTPS
- 操作日志保留天数（默认 180 天，是否满足审计要求）
- 是否保留 Swagger，以及访问控制方式
- 种子账号 `vben/admin/jack` 的生产密码策略：首次登录强制改密，还是直接禁用演示账号
- 数据库备份频率、保留周期、恢复演练责任人
