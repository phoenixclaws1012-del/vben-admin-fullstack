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
| `CONFIG_ENCRYPTION_KEY` | 至少 32 位，不能是默认值 | 参数敏感值加解密，部署后不要再改，否则已加密参数无法解密 |
| `LOG_RETENTION_DAYS` | 建议 180，`0` 表示不清理 | 定时清理操作日志 |
| `AGENT_DAILY_REQUESTS_PER_USER` | 默认 `200`，`0` 或负数表示不限制 | 单用户每日对话请求次数上限（`user_id + 自然日`，Redis 计数） |
| `AGENT_DAILY_TOKENS_PER_USER` | 默认 `200000`，`0` 或负数表示不限制 | 单用户每日 token 合计上限（输入 + 输出，`user_id + 自然日`） |
| `AGENT_DAILY_COST_PER_AGENT` | 默认 `5`，`0` 或负数表示不限制 | 单 Agent 每日折算成本上限（`agent_key + 自然日`，口径复用 run 成本公式） |

配额计数存 Redis，键带自然日后缀，TTL 到次日零点后 2 小时，跨天自然重置；超限返回 **429**，响应头 `Retry-After` 指向次日零点剩余秒数。Redis 不可用时 **fail-open**（放行并记 warn 日志），避免缓存故障阻断对话可用性；该取舍的风险是 Redis 故障期间可能超配额。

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
- 目标只开放 22/80；5320、5432、6379 不应公网开放。数据库和 Redis 已确认仅监听 `127.0.0.1`；API 新版本默认也只监听 `127.0.0.1`，旧版本仍是 `0.0.0.0:5320`；
- 环境变量使用 `deploy/demo-api.env.example`，其中 `COOKIE_SECURE=false` 仅适用于 HTTP 演示。

> **范围决策（2026-12-09）**：本期明确不做 HTTPS、不绑域名，继续使用 `http://106.53.104.246/`。由此 refresh token 会以明文 HTTP 传输，只按内部演示环境使用，不对外推广；后续转正式环境时再按第 4 节补 TLS 与 `COOKIE_SECURE=true`。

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

## 9. 2026-12-06 演示环境实施记录

演示环境已按本文方案完成一次完整部署，构建、上传、迁移、启动、登录和动态菜单验证均已走通。注意：本轮新增功能尚未打入发布包，当前仍为演示环境。

### 9.1 环境与版本

| 项 | 实际值 |
| --- | --- |
| 云服务器 | 腾讯云 Ubuntu 22.04，2 核 2G，40G 系统盘，2G swap |
| Nginx | 1.18，监听 80，`server_name _` |
| PostgreSQL | 14，本机 5432 |
| Redis | 6.0.16，本机 6379，`maxmemory 128mb` |
| Node.js | 22，API 单进程 |
| 发布包 | 当前运行 `vben-2c2g-20261209-monitor-online.tar.gz`；上一版 `vben-2c2g-20261209-session-idle` 保留回滚 |
| 发布目录 | `/opt/vben/releases/vben-2c2g-20261209-monitor-online` |
| 当前软链 | `/opt/vben/current` |
| 共享目录 | `/opt/vben/shared/uploads`、`/opt/vben/shared/api.env` |

实际公网 IP、数据库/Redis 密码和 JWT 密钥不写入仓库，统一保存在服务器 `/opt/vben/shared/api.env`（权限 `600`，属主 `vben:vben`）。

### 9.2 本次部署修复

- **登录接口兼容**：前端不再提交 `selectAccount`、`captcha`；后端 `LoginDto` 仍用 `@Allow()` 兼容旧版演示前端，避免全局 `forbidNonWhitelisted` 报 `property selectAccount should not exist`。
- **登录页精简**：移除 Super/Admin/User 演示账号下拉，只保留用户名、密码、滑块验证码；默认值为 `vben / 123456`。
- **登录图形验证码**：设置 `CAPTCHA_ENABLED=true` 后，登录必须携带服务端签发的 `captchaId` 与 `captchaCode`（120 秒有效、一次性）；默认关闭以兼容本地演示与自动化测试，公网部署建议开启。
- **发布包权限**：必须对 `readlink -f /opt/vben/current` 得到的真实 release 目录执行 `chown/chmod`，不要直接对 `current` 软链执行 `chown -R`。否则 `contracts/package.json` 仍归 root 且权限为 `600`，API 会报 `Cannot find module '@vben/contracts'`。
- **菜单种子**：`SeedService.seedMenus()` 改为按菜单 ID 补齐缺失项，不再因为日志菜单 `207` 已存在就整体跳过，导致 Dashboard、系统管理等菜单缺失、登录后进入 404 fallback。
- **路由实例**：`apps/web-admin/vite.config.ts` 固定 `vue-router` 单实例，并 dedupe `vue/pinia`，修复 `Cannot read properties of undefined (reading 'beforeEach')`。
- **Fallback 保护**：路由实例为空时，返回按钮改为整页跳转，避免二次异常。

### 9.3 验证结果

- `pnpm --filter @vben/api exec jest --runInBand`：34 个测试套件、207 个用例通过。
- `pnpm exec playwright test --config=playwright.e2e.config.ts`：39 个 API E2E 通过。
- `pnpm exec playwright test --config=playwright.ui.config.ts`：15 个浏览器 E2E 通过（用户、部门、字典、菜单、公告、任务、导入导出、参数、工作台、岗位、文件）。
- `pnpm --filter @vben/api typecheck`、`pnpm --filter @vben/web-admin typecheck`：通过。
- 本地 Playwright 打开 `http://127.0.0.1:4173/#/auth/login`：无 page error，登录页无角色下拉，默认值为 `vben / 123456`。
- 服务器侧：Nginx 静态页、`/api/health`、登录、动态菜单和系统管理页面已跑通。
- git：部署与修复提交为 `3b9066c feat(deploy): add 2C2G single-server demo deployment`，尚未 `push`。

### 9.4 仍需处理

- [ ] 腾讯云安全组只放行 22/80。数据库和 Redis 已确认仅监听 `127.0.0.1`，无需对外。
- [x] API 已用新发布包替换，`/api/health` 返回 200；`ss -tlnp | grep 5320` 确认仅监听 `127.0.0.1`。
- [ ] 数据库、Redis、JWT 均为演示凭据；默认账号 `vben/admin/jack` 密码仍为 `123456`，公开演示前必须轮换或禁用。
- [ ] `apps/web-admin/.env.production` 被 gitignore，新环境依赖打包脚本的 `/api` 默认值和 `VITE_GLOB_API_URL` 兜底。
- [ ] 如需长期使用，再补 HTTPS、域名、数据库备份和日志容量监控；本期已明确不做 HTTPS。仓库保留 `scripts/deploy/production/` 下的脚本和 Nginx 示例。

### 9.5 正式环境还需确认

- 正式前端域名、API 域名，以及 TLS 证书签发和 HTTPS 终止层
- 正式 PostgreSQL / Redis 地址、账号、密码和备份策略
- 操作日志保留天数是否按 180 天执行
- 是否保留 Swagger，以及访问控制方式
- 种子账号是首次登录强制改密，还是直接禁用

### 9.6 2026-12-09 监控与在线增强上线记录

- **发布包**：`vben-2c2g-20261209-monitor-online.tar.gz`，大小 28 MB，上传后压缩包 SHA256 校验通过，包内 `SHA256SUMS` 全量校验通过。
- **备份**：上线前备份 `/opt/vben/shared/backup/vben_admin-20261209-213812-pre-monitor-online.dump`，`pg_restore -l` 校验可读。
- **部署**：停止 `vben-api` → 切换 `/opt/vben/current` → 对真实 release 目录 `chown vben:vben` → 挂载 `/opt/vben/shared/uploads` → 执行 `vben-api-migrate`（本次执行 5 个迁移）→ 启动 `vben-api`。
- **验证**：
  - `http://127.0.0.1:5320/api/health` 返回 200，`database` 为 `up`；
  - 登录 `vben` 返回 201，`mustChangePassword=false`；
  - `/api/system/monitor/server` 返回 200，`/api/system/monitor/history` 返回采样点；
  - `/api/system/online/list` 返回 200；
  - 公网 `http://106.53.104.246/` 返回 200，浏览器登录后监控页可见“最近采样”表格，在线用户页可打开“会话详情”抽屉。
- **回滚点**：上一版 `/opt/vben/releases/vben-2c2g-20261209-session-idle`，回滚时改软链并重启 `vben-api`；数据库迁移为向前兼容变更，本次不做回滚。
- **HTTPS**：按范围决策不做，继续 HTTP 演示；`COOKIE_SECURE=false`，风险已记录。

### 9.7 2026-12-10 P2 知识库上线记录

- **发布包**：`vben-2c2g-20261210-p2-kb.tar.gz`，45 MB / 19775 个文件；压缩包与包内 `SHA256SUMS` 均全量校验通过。
- **备份**：`/opt/vben/shared/backup/vben_admin-20261210-220417-pre-p2.dump`，`pg_restore -l` 校验可读。
- **迁移**：共执行 10 个，新增 `sys_agent_*`、`kb_document` / `kb_chunk` / `kb_ingest_task` 等 14 张表，并种下默认 agent、5 个工具与 statistics v2 定义。
- **两个环境前置（已写回 `scripts/deploy/2c2g/README.md`）**：
  - 迁移需要 pgvector。Ubuntu 默认源没有，需从 PGDG 源装 `postgresql-14-pgvector`，并由超级用户预先 `CREATE EXTENSION "vector"`；普通库用户没有建扩展权限，否则 `KnowledgeBase1796646000000` 报 `permission denied to create extension "vector"`。
  - Nginx 需要 `location ^~ /uploads/` 反代到 `127.0.0.1:5320`。上传文件走 API 鉴权出口，静态后缀正则会把 `.png` 直接 404。`scripts/deploy/2c2g/nginx.conf` 已补。
- **模型配置（当前线上状态）**：模型库只保留对话模型 `standard-chat`（GLM，硅基流动）与向量模型 `qwen-qwen3-embedding-0.6b`（`Qwen/Qwen3-Embedding-0.6B`，`capabilities.embedding=true`）；供应商只保留 `siliconflow`（`https://api.siliconflow.cn/v1`）。早期 P2 阶段曾配置的 `strong-chat` / `backup-chat` / `router-mini` 与备用 OpenAI 供应商已在后续清理。API key 在服务器上用 `CONFIG_ENCRYPTION_KEY` 重新加密后入库，本文档不记录任何密钥。
- **验证**：
  - `ss -lntp` 确认 5320 只监听 `127.0.0.1`，`/api/health` 本机与公网均 200；
  - 上传《运维值班手册（线上样例）》，8 秒内 `pending → ready`；检索“发布后多久出现 P0 可以直接回滚”首条命中回滚规则；
  - `/api/agent/chat` SSE 正常，`search_knowledge` 被真实调用，回答带章节出处，usage 4299/264；
  - 公告图片上传 `bizType=notice` 成功，`/uploads/...` 带 token 200、无凭证 401；
  - 首页与 JS 资源 200，SPA 路由回退正常。
- **遗留**：线上 `admin` 口令与文档默认 `123456` 不一致（未改动，冒烟时临时重置后已还原）；公告示例图片 70B 留在上传目录。早期占位的备用 OpenAI 供应商已在后续清理。

### 9.8 2026-12-10 Agent 管理页完善上线记录

- **发布包**：`vben-2c2g-20261210-agent-admin.tar.gz`，45 MB / 19791 个文件；压缩包与包内 `SHA256SUMS` 全量校验通过。
- **备份**：`/opt/vben/shared/backup/vben_admin-20261210-233722-pre-agent-admin.dump`，`pg_restore -l` 校验可读。
- **迁移**：执行 1 个（`1796650000000-AgentModelDelete`），插入 `2180403 / AgentModelDelete / Agent:Model:Delete`，只追加给 `code='super'` 角色；`admin` 保持无该权限。
- **内容**：定义页按 key 归并版本、版本历史、发布失败透出 golden set 原因；工具页 schema 详情与列表启停；运行页筛选、汇总与详情定位（后端 `run/list` 新增 agentKey/status/startTime/endTime，新增 `run/summary`，SQL 聚合）；模型页能力全展示、启停与物理删除（被定义引用时 422 并返回 Agent key 清单）；指标页启停与口径说明；知识库失败原因直显与详情抽屉。
- **验证**：
  - `vben-api` / nginx / PostgreSQL / Redis 均 active，5320 仍只监听 `127.0.0.1`，本机与公网 `/api/health` 均 200；
  - `GET /api/agent/model/list`、`GET /api/agent/knowledge/list` 200；`GET /api/agent/run/summary` 返回 `successRate/avgLatencyMs/totalCost/inputTokens/outputTokens`，当前 1 条成功 run：成功率 1、平均 9762ms、成本 0.040728；
  - `GET /api/agent/run/list?agentKey=statistics&status=succeeded` 过滤生效；
  - 未登录 `DELETE /api/agent/model/:id` 401，`admin` 调用 403（权限码生效），删除成功与 422 引用保护由 315 条后端测试覆盖；
  - 首页与 6 个 Agent 管理路由均 200，5 分钟内 API 零错误。
- **遗留**：`admin` 角色看不到模型删除入口；需要时由超管操作，或显式把 `2180403` 加入 admin 权限数组。本次未改线上账号口令，冒烟用的临时重置已还原。
- **23:55 热修**：`vben-2c2g-20261210-agent-admin-r2` 修复超管被 `permissionScope=role:admin` 挡住、`/api/agent/chat` 返回 500「没有可用的 Agent」。`canSee` 对 `super` 直接放行，补 2 条单测，API 54 suites / 317 tests 通过。线上用 `vben/super` 实测 chat 200，命中 `statistics`，调用 `search_knowledge` 并按《运维值班手册》回答「30 分钟内 P0 可回滚」。

### 9.9 2026-12-12 Agent 工具生命周期与指标分析上线记录

- **发布包**：`vben-2c2g-20261212-agent-lifecycle.tar.gz`，46 MB；压缩包与包内 `SHA256SUMS` 均全量校验通过。
- **备份**：`/opt/vben/shared/backup/vben_admin-pre-agent-lifecycle-20261212-214439.dump`，`pg_restore -l` 校验可读；库大小 12 MB。
- **迁移**：执行 `ToolLifecycle1796658000000`，新增 `sys_agent_tool_revision`，并为 `sys_agent_tool` 补 `version / owner / risk_level / deprecated / updated_by / updated_by_name`；启动日志 `executed 1 migration(s)`。
- **内容**：工具配置版本化、变更说明与回滚，工具列表增加负责人、风险等级、弃用状态与版本；指标试算支持按日/周/月分桶、上一周期/去年同期对比，周期窗口同样执行小样本抑制；`query_metric` 支持 `grain / comparison`，`describe_metric` 返回可用粒度与对比方式。
- **验证**：
  - `vben-api / nginx / postgresql / redis-server` 均 active，5320 仍只监听 `127.0.0.1`，`/api/health` 返回 200；
  - `GET /api/agent/tool/list` 返回 `version / owner / riskLevel / deprecated / revisionCount`；
  - `GET /api/agent/tool/:id/revisions` 返回初始版本快照；
  - 指标按月/周分桶返回 `bucket`，上一周期对比返回 `previousValue / delta / suppressed`；同一请求同时传 `grain` 与 `comparison` 被 400 拒绝；
  - 公网首页 200，静态资源命中新构建 `index-index-D1UsYTnc.js`。
- **回滚点**：`/opt/vben/releases/vben-2c2g-20261212-agent-semantic`，回滚时切软链并重启 `vben-api`；本次迁移为向前兼容变更，不做数据库回滚。

### 9.10 2026-12-12 Agent 运行反馈上线记录

- **发布包**：`vben-2c2g-20261212-agent-feedback.tar.gz`，46 MB；压缩包与包内 `SHA256SUMS` 均校验通过。
- **备份**：`/opt/vben/shared/backup/vben_admin-pre-agent-feedback-20261212-230103.dump`。
- **迁移**：执行 `AgentFeedback1796659000000`，新建 `sys_agent_feedback`，`sys_agent_message` 增加 `run_id` 与 `(run_id, created_at)` 索引；启动日志 `executed 1 migration(s)`。
- **内容**：工作台助手消息支持赞 / 踩与差评原因、备注；运行页新增「质量反馈」抽屉，可按评分、状态、Agent、时间筛选，查看问答快照、处理状态，并把问题转成评测用例；反馈行级过滤沿用系统数据范围。
- **验证**：
  - `vben-api / nginx` 均 active，`/api/health` 返回 200；
  - `POST /api/agent/feedback`、`GET /list`、`GET /summary`、`POST /:id/status` 全部返回成功；
  - 冒烟反馈已从生产库删除，反馈表当前为空；
  - 首页 200，静态资源命中新构建 `index-index-AzSP1yH5.js`。
- **回滚点**：`/opt/vben/releases/vben-2c2g-20261212-agent-action-fix`；本次迁移为向前兼容变更，回滚代码时可保留新表，不做数据库回滚。

### 9.11 2026-12-13 Agent 数据接入上线记录

- **发布包**：`vben-2c2g-20261213-agent-data-access-r3.tar.gz`，45 MB；压缩包与包内 `SHA256SUMS` 均校验通过。
- **迁移**：无。沿用 `sys_metric_definition`、`sys_agent_eval_case` 现有结构。
- **内容**：指标管理改为「数据接入」，拆「指标口径 / 数据表」两个页签；新增指标改为三步向导（业务定义 → 数据口径 → 保存草稿并试算 → 启用并生成评测）；指标列表改业务视角，展示近 7 天调用与评测引用；新增数据表只读元数据与字段抽屉；指标更新支持按 id 局部合并，`key` 创建后不可修改，启停可只传 `status`；删除指标增加评测引用保护；详情抽屉支持对已有指标补生成总量/分组/趋势三条评测用例。
- **验证**：
  - `vben-api / nginx` 均 active，`/api/health` 返回 200；
  - 生产菜单显示「数据接入」，两个页签正常；指标列表 5 条，状态均启用；
  - 数据表页签显示登录日志、操作日志、传输任务、用户 4 张表；用户表字段 13 个，不含 password / phone / email 等敏感列；
  - 向导默认 Agent 为 `statistics`；创建草稿 `metric_access_smoke` 并试算成功，0 行且 1 个分组因样本不足隐藏；
  - 列表开关以 `PUT /api/agent/metric/:id` 仅传 `status` 启停成功，验证局部更新；
  - 详情抽屉生成 3 条评测用例；被引用后删除返回 409 并提示引用数；
  - 清理评测用例与测试指标后，指标列表恢复 5 条，生产库无 `metric_access_smoke` 残留。
- **回滚点**：`/opt/vben/releases/vben-2c2g-20261212-agent-feedback`；无数据库迁移，回滚代码即可。

### 9.12 2026-12-13 Agent 指标治理二期上线记录

- **最终发布包**：`vben-2c2g-20261213-agent-governance-r20.tar.gz`，46 MB；压缩包与包内 `SHA256SUMS` 均校验通过。r3 为 lint/类型收口后重建；r4-r7 调整指标列表列宽与行高；r8 曾切到 shadcn Tabs；r9 改用 `@vben-core/tabs-ui` 的 `TabsView`；r10 将页签收进 `Page` 的 `title/description/extra` 头部；r11 改为 `Page` 内容区包裹 `antdv-next` 的 `Tabs`；r12 统一白底、去掉重复标题并放大页签；r13 文本列左对齐；r14 去掉页头，页签直接置顶；r15 让表格占满页签剩余高度；r16-r17 调整顶部与四周留白；r18-r19 内容区改为带外边距的圆角卡片，并收窄列宽消除横向滚动；r20 页签字号改为 medium。
- **迁移**：`MetricGovernance1796660000000`，执行 1 个迁移；新增 `sys_metric_definition.version`、`updated_at`、`updated_by`、`updated_by_name` 与 `sys_metric_definition_revision`，并为 5 条存量指标回填 v1 `seed` 快照。
- **迁移前备份**：`/opt/vben/backups/pre-metric-governance-20261213-003814.dump`（`pg_dump -Fc`，175 KB）。
- **内容**：
  - 指标版本历史：新增、更新、YAML 导入、回滚都追加不可变快照；详情抽屉展示 `vN`、动作、操作人、变更字段，支持回滚生成新版本，不覆盖历史；
  - YAML 导入导出：全量导出不含范围策略；导入默认 dry-run，逐条校验表/列/敏感字段，全部通过后单事务写入；同名指标需显式覆盖；
  - 调用看板：新增第三个页签，展示窗口内取数、活跃指标、零调用指标、日均取数、每日趋势、Top 指标与零调用清单，支持 7 / 14 / 30 天；
  - 指标详情补齐 `diffFromCurrent`，回滚确认只提示相对当前口径真正变化的字段。
- **验证**：
  - `vben-api / nginx` active，`/api/health` 200，当前软链指向 `vben-2c2g-20261213-agent-governance-r20`；前端入口 `index-index-2Y4syqHe.js`；
  - 生产指标列表 5 条、状态均启用；版本历史显示 5 条 v1 初始快照；
  - 新建 `version_smoke` 草稿并试算，编辑生成 v2，回滚生成 v3，确认版本递增、快照不覆盖；测试指标已删除，版本快照级联清理；
  - 导入 `yaml_smoke` 成功，新增 v1 `import` 快照；同名未覆盖时导入被拒绝并返回问题；测试指标已删除；
  - 调用看板 7 / 30 天切换正常，空窗口显示 5 条零调用指标，图表 canvas 正常渲染；
  - 生产库最终 `sys_metric_definition=5`、`sys_metric_definition_revision=5`，无 `version_smoke` / `yaml_smoke` 残留；
  - 测试：API 84 suites / 664 用例、指标前端 14 用例、`pnpm check` 41 任务通过。
- **回滚点**：`/opt/vben/releases/vben-2c2g-20261213-agent-governance-r19`；更早稳定版 `vben-2c2g-20261213-agent-data-access-r3`。迁移只做向前兼容变更；如必须回滚迁移，先在构建机连接备份库执行 down，再切回旧 release。

### 9.13 2026-12-14 操作列溢出提示修复上线记录

- **问题**：表格全局 `showOverflow: true`，操作列内容比列宽宽几个像素时，vxe-table 会把整格纯文本拼成提示，悬停“更多”按钮弹出“详情修改”“立即执行修改”这类粘连文案。
- **发布包**：`vben-2c2g-20261214-action-column-fix.tar.gz`，46 MB；压缩包与包内 `SHA256SUMS` 均校验通过。
- **改动**：用户管理（175→190）、定时任务（140→215）、在线会话（140→165）、参数配置（190→215）、字典管理（180→205）、文件管理（150→175）六个操作列加 `showOverflow: false` 并放宽列宽，实测内容不再溢出。
- **本次只发前端**：`api` 目录软链到 `vben-2c2g-20261213-agent-governance-r20/api`（新包里的 `api` 改名 `api-head-notdeployed` 保留，因为含未验证的 service 拆分提交），`vben-api` 未重启。
- **验证**：`nginx / vben-api` active，`/api/health` 200，当前软链指向 `vben-2c2g-20261214-action-column-fix`，前端入口 `index-index-CoL9BPAi.js`；生产包内 `data` 相关 chunk 已包含 `showOverflow:!1` 与新列宽；本地 5777 逐页测量 20 个列表页操作列，溢出量全部归零。
- **回滚点**：`/opt/vben/releases/vben-2c2g-20261213-agent-governance-r20`。

### 9.14 2026-12-15 LangChain / LangGraph 模型层上线记录

- **发布包**：`vben-2c2g-20261215-langchain-agent.tar.gz`，81 MB（新增 `@langchain/core`、`@langchain/openai`、`@langchain/langgraph`，体积较上一版 +35 MB）；压缩包 SHA256 校验通过。
- **备份**：`/opt/vben/shared/backup/vben_admin-pre-langchain-20261215-2005.dump`，`pg_restore -l` 校验可读。
- **迁移**：无。表结构未变，`current` 直接切新 release。
- **内容**：Agent 主体编排改 LangGraph（`StateGraph(MessagesAnnotation)` + `ToolNode`），工具改 `tool()`/`invoke`，RAG 改 `OpenAIEmbeddings` 与 `ChatOpenAI`，AI SDK 只在 UI 流胶水层与前端 `useChat` 保留。
- **验证**：
  - `vben-api / nginx` active，5320 仍只监听 `127.0.0.1`，本机与公网 `/api/health` 均 200；
  - 取数链路：「本月新增用户有多少」→ 规则命中 `statistics`，chunk 序列 `start → data-stage(context) → tool-input(query_metric) → data-stage(tool) → tool-output → text-* → finish`，答案「本月新增用户 5 人，比上一周期 +5 人」，span 树 `route → rewrite → agent → llm → tool:query_metric → llm`；
  - RAG：`POST /api/agent/knowledge/search` 命中《运维值班手册》「发布后 30 分钟内 P0 可回滚」原文，向量检索走 `OpenAIEmbeddings`，0.2 秒返回；
  - 落库：assistant 消息 parts 为 `tool-query_metric` + `text`，前端入口 `index-index-vV1xjRaC.js`。
- **两点观察（非本次改动引入）**：
  - 小模型路由 `LLM_ROUTE_TIMEOUT_MS=1200` 对硅基流动 GLM 偏紧，两次非规则问题都 `AbortError: Request was aborted` 后退回规则；无规则命中时落到默认 Agent `report-draft`（无工具），所以知识类问题会被该 Agent 的域外回复挡掉。超时常量来自 `595f743`，是否放宽待定。
  - `statistics` 的回答里「11月」「0 人」未溯源，numeric provenance 把 run 标记 `degraded`，属既有校验口径。
- **回滚点**：`/opt/vben/releases/vben-2c2g-20261214-action-column-fix`（该版本 `api` 软链到 r20，可整体回退）；无数据库迁移。
