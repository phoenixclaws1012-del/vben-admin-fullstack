# 2C2G 单服务器部署说明（IP 访问 / 演示）

> 拓扑：一台 2 核 2G 服务器，Nginx + Node API + PostgreSQL + Redis 全部在本机。
> Nginx 监听 80，静态前端直接托管，`/api/` 反向代理到 `127.0.0.1:5320`。
> 访问方式：`http://<服务器IP>/`，不使用域名和 HTTPS，仅用于演示。
> 构建方式：本地/CI 打包，服务器只解压和启动，不执行 `pnpm build`。
> 2026-12-06 已按本手册在腾讯云 Ubuntu 22.04 / 2C2G 上完成一次部署：Nginx 1.18、PostgreSQL 14、Redis 6.0.16、Node 22，发布包 `vben-2c2g-20261206-234323`。

## 1. 本地打包

```bash
pnpm install
pnpm package:2c2g
```

默认按同域部署，前端 API 地址为 `/api`，正好走 Nginx 反代。

产物：

```text
release/vben-2c2g-<版本>.tar.gz
release/vben-2c2g-<版本>.tar.gz.sha256
```

压缩包结构：

```text
vben-2c2g-<版本>/
├── api/                 # dist + 生产 node_modules + package.json + .env.production.example
├── web/                 # 前端静态文件
├── deploy/              # nginx、systemd、PostgreSQL、Redis、演示环境变量模板
├── VERSION
└── SHA256SUMS
```

如果本地已经构建过，可以跳过构建：

```bash
pnpm package:2c2g --skip-build
```

## 2. 服务器准备

以下以 Ubuntu 22.04、Node.js 22 为例。PostgreSQL/Redis 建议用 PGDG/Redis 官方源安装较新版本；Ubuntu 22.04 默认源通常是 PostgreSQL 14、Redis 6，命令同样适用，只是配置路径要换成实际版本。

```bash
sudo apt update
sudo apt install -y nginx postgresql redis-server

# Node.js 22 请按官方源安装，确保 node 在 /usr/bin/node
node -v
```

创建运行用户和目录：

```bash
sudo useradd --system --home /opt/vben --shell /usr/sbin/nologin vben
sudo mkdir -p /opt/vben/releases /opt/vben/shared/uploads
sudo chown -R vben:vben /opt/vben
```

## 3. 上传并解压

本地把 `<版本>`、`<服务器IP>` 替换成实际值：

```bash
# 先建上传目录，避免直接写 /tmp
ssh ubuntu@<服务器IP> 'mkdir -p ~/vben-upload'
scp release/vben-2c2g-<版本>.tar.gz* ubuntu@<服务器IP>:~/vben-upload/
```

服务器：

```bash
cd ~/vben-upload
sha256sum -c vben-2c2g-<版本>.tar.gz.sha256
sudo tar -xzf vben-2c2g-<版本>.tar.gz -C /opt/vben/releases
ls /opt/vben/releases
```

先核对压缩包内 `SHA256SUMS`：

```bash
cd /opt/vben/releases/vben-2c2g-<版本>
sha256sum -c SHA256SUMS
```

切换当前版本并挂载上传目录：

```bash
sudo ln -sfn /opt/vben/releases/vben-2c2g-<版本> /opt/vben/current
sudo ln -sfn /opt/vben/shared/uploads /opt/vben/current/api/uploads

# 注意：不要对 /opt/vben/current 这个软链直接 chown -R，
# GNU chown 默认 -P 不会进入软链目标，会导致文件仍归 root 所有。
RELEASE="$(readlink -f /opt/vben/current)"
sudo chown -R vben:vben "$RELEASE"
sudo chmod -R u+rwX,go+rX "$RELEASE"
```

## 4. 配置环境变量

发布包不带真实 `.env`。演示环境用包里的 `deploy/demo-api.env.example`：

```bash
export SERVER_IP=<服务器IP>

sudo cp /opt/vben/current/deploy/demo-api.env.example /opt/vben/shared/api.env
sudo sed -i "s/SERVER_IP/$SERVER_IP/g" /opt/vben/shared/api.env
sudo chown vben:vben /opt/vben/shared/api.env
sudo chmod 600 /opt/vben/shared/api.env
sudo vim /opt/vben/shared/api.env
```

必须替换：

- `CHANGE_ME_DB_PASSWORD`：数据库密码，至少 12 位
- `CHANGE_ME_REDIS_PASSWORD`：Redis 密码，至少 8 位
- `CHANGE_ME_ACCESS_SECRET`、`CHANGE_ME_REFRESH_SECRET`：两个不同的随机值，至少 32 位
- `CORS_ORIGIN`、`PUBLIC_BASE_URL`：确认是 `http://<服务器IP>`，不要带结尾斜杠

生成密钥：

```bash
openssl rand -base64 48
openssl rand -base64 48
```

演示模板的关键值：

```env
NODE_ENV=production
PORT=5320
HOST=127.0.0.1
PUBLIC_BASE_URL=http://<服务器IP>
CORS_ORIGIN=http://<服务器IP>
COOKIE_SECURE=false
TRUST_PROXY=true
DB_SYNCHRONIZE=false
LOG_RETENTION_DAYS=30
```

`COOKIE_SECURE=false` 只适用于 HTTP + IP 演示；以后接域名和 HTTPS 时必须改回 `true`。

## 5. 创建数据库并调整 PostgreSQL / Redis

创建数据库用户和库（如果已经存在就跳过）：

```bash
sudo -u postgres psql -c "CREATE USER vben WITH PASSWORD '<数据库密码>';"
sudo -u postgres createdb -O vben vben_admin
```

知识库检索依赖 pgvector，迁移里会执行 `CREATE EXTENSION IF NOT EXISTS "vector"`：

```bash
# Ubuntu 22.04 默认源没有 pgvector；PGDG 源在国内可换 https://mirrors.aliyun.com/postgresql/repos/apt
echo "deb https://mirrors.aliyun.com/postgresql/repos/apt jammy-pgdg main" \
  | sudo tee /etc/apt/sources.list.d/pgdg.list
curl -fsSL https://mirrors.aliyun.com/postgresql/repos/apt/ACCC4CF8.asc \
  | sudo gpg --dearmor -o /etc/apt/trusted.gpg.d/pgdg.gpg
sudo apt update && sudo apt install -y postgresql-14-pgvector

# 普通库用户没有建扩展权限，先用超级用户建好；迁移里的 IF NOT EXISTS 才是空操作
sudo -u postgres psql -d vben_admin -c 'CREATE EXTENSION IF NOT EXISTS "vector";'
```

否则 `KnowledgeBase` 迁移会以 `permission denied to create extension "vector"` 失败，`/opt/vben/current` 切过去后 API 也起不来。

调整参数：

```bash
# 先确认实际版本和配置路径（Ubuntu 默认可能不是 16）
psql --version
redis-server --version
PG_MAJOR=$(ls /etc/postgresql | head -n1)

# 备份原配置
sudo cp "/etc/postgresql/$PG_MAJOR/main/postgresql.conf" "/etc/postgresql/$PG_MAJOR/main/postgresql.conf.bak"
sudo cp /etc/redis/redis.conf /etc/redis/redis.conf.bak

# 把 deploy/postgresql-2c2g.conf 合并进 postgresql.conf
# 把 deploy/redis-2c2g.conf 合并进 redis.conf，并设置 requirepass
sudo vim "/etc/postgresql/$PG_MAJOR/main/postgresql.conf"
sudo vim /etc/redis/redis.conf
sudo systemctl restart postgresql redis-server
```

确认 PostgreSQL 和 Redis 只监听本机：

```bash
sudo ss -lntp | grep -E ':(5432|6379)\b'
```

`redis.conf` 至少确认：

```conf
bind 127.0.0.1
requirepass <Redis密码>
```

不要把 5432、6379、5320 暴露到公网安全组；只开放 22 和 80。

## 6. 配置 Nginx（IP 访问）

```bash
# 这是完整的 nginx.conf，不是 conf.d 里的 server 片段
sudo cp /etc/nginx/nginx.conf /etc/nginx/nginx.conf.bak
sudo cp /opt/vben/current/deploy/nginx.conf /etc/nginx/nginx.conf
sudo nginx -t
sudo systemctl reload nginx
```

包里的 Nginx 配置已经按 IP 访问写好：

```nginx
listen 80 default_server;
server_name _;
root /opt/vben/current/web;
location ^~ /uploads/ { proxy_pass http://127.0.0.1:5320; }
location /api { proxy_pass http://127.0.0.1:5320; }
```

`/uploads/` 必须用 `^~` 前缀转发到 API，不能 alias 到磁盘：文件出口要按 token 与知识库 ACL 鉴权，而下面的静态后缀正则会把 `.png` 直接命中并返回 404。

不需要改域名，也不需要证书。以后要上 HTTPS，再把证书和 443 配置补到同一个 server 块。

## 7. 执行迁移并启动

```bash
sudo cp /opt/vben/current/deploy/vben-api.service /etc/systemd/system/
sudo cp /opt/vben/current/deploy/vben-api-migrate.service /etc/systemd/system/
sudo systemctl daemon-reload

# 先迁移
sudo systemctl start vben-api-migrate
sudo systemctl status vben-api-migrate

# 再启动 API
sudo systemctl enable --now vben-api
sudo systemctl status vben-api
```

检查：

```bash
curl http://127.0.0.1:5320/api/health
journalctl -u vben-api -n 50 --no-pager
```

从浏览器访问：

```text
http://<服务器IP>/
```

## 8. 增加 swap（2C2G 必做）

```bash
sudo fallocate -l 2G /swapfile
sudo chmod 600 /swapfile
sudo mkswap /swapfile
sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
sudo sysctl vm.swappiness=10
```

## 9. 更新与回滚

更新：

```bash
# 上传新包、解压到新的 releases 目录、核对 SHA256
sudo ln -sfn /opt/vben/releases/vben-2c2g-<新版本> /opt/vben/current
sudo ln -sfn /opt/vben/shared/uploads /opt/vben/current/api/uploads
RELEASE="$(readlink -f /opt/vben/current)"
sudo chown -R vben:vben "$RELEASE"
sudo chmod -R u+rwX,go+rX "$RELEASE"
sudo systemctl restart vben-api
```

回滚：

```bash
sudo ln -sfn /opt/vben/releases/vben-2c2g-<旧版本> /opt/vben/current
sudo systemctl restart vben-api
```

数据库迁移只做向前兼容变更；发布包不带源码和 `tsx`，服务器不执行 `migration:revert`。确需回滚迁移时，在构建机连接备份库执行，并先备份。

## 10. 演示环境注意事项

- 服务器上不要执行 `pnpm install`、`pnpm build`、`vite`，只解压产物。
- 服务器迁移用 `node dist/database/run-migrations.js`，不需要源码。
- API 只跑一个 Node 进程，不要 PM2 cluster。
- 建议给 API 设置 `MemoryMax=768M`，给 PostgreSQL 512M 左右上限；Redis 128M。
- 日志保留设为 30 天，避免 `sys_log` 占满 2C2G 磁盘。
- 备份使用 `pg_dump`，放在低峰期执行。
- 上线后观察 `free -h`、`systemctl status vben-api`、`journalctl -u vben-api` 和 swap 使用量。
- 这是演示配置：没有 HTTPS、没有域名、没有 WAF。演示结束建议关机或加访问控制。

## 11. 本次部署已处理问题（2026-12-06）

### 11.1 登录报 `selectAccount` / `captcha` 不允许

现象：

```text
property selectAccount should not exist
property captcha should not exist
```

原因：全局 `ValidationPipe` 开启了 `forbidNonWhitelisted`，而登录 DTO 只有 `username/password`，旧演示前端还提交了角色下拉和滑块字段。

处理：

- 前端登录提交只保留 `username/password`；
- 后端 `LoginDto` 用 `@Allow()` 兼容可选的 `selectAccount`、`captcha`，不关闭全局校验；
- 登录页已移除 Super/Admin/User 角色下拉，只保留用户名、密码、滑块验证码。

### 11.2 API 启动报 `Cannot find module '@vben/contracts'`

原因：发布包里 `contracts/package.json` 权限为 `600`，而 `chown -R` 直接作用在 `/opt/vben/current` 软链上时，GNU chown 默认不会进入软链目标，文件仍归 root 所有，Node 以 `vben` 身份读取失败。

处理：

```bash
RELEASE="$(readlink -f /opt/vben/current)"
sudo chown -R vben:vben "$RELEASE"
sudo chmod -R u+rwX,go+rX "$RELEASE"
sudo systemctl restart vben-api
```

不要对 `/opt/vben/current` 本身执行 `chown -R`。

### 11.3 登录后菜单为空 / 进入 404 fallback

现象：前端 fallback 报 `Cannot destructure property 'push' of 'x(...)' as it is undefined`，侧边栏没有 Dashboard、系统管理等菜单。

原因：迁移先写入了日志菜单 `207`，旧 `SeedService.seedMenus()` 看到菜单表已有数据就整体跳过，其余种子菜单没有写入；登录后跳转 `/dashboard/workspace` 找不到路由。

处理：`seedMenus()` 改为按菜单 ID 补齐缺失项，不再以“表里是否已有菜单”作为整体跳过条件。重启 API 会自动补菜单，不需要手工 SQL。

### 11.4 控制台报 `Cannot read properties of undefined (reading 'beforeEach')`

原因：pnpm 工作区把 `vue-router` 解析成多个 peer 变体，运行时存在两份路由实例，组件里的 `useRouter()` 拿到 `undefined`。

处理：

- `apps/web-admin/vite.config.ts` 用 `createRequire` 解析应用侧 `vue-router`，通过 `resolve.alias` 固定到单一实例；
- 增加 `dedupe: ['vue', 'vue-router', 'pinia']`；
- fallback 返回按钮增加路由实例为空时整页跳转的保护。

这是构建侧修复，服务器只需部署新包，不需要额外操作。

## 12. 本次部署记录

- 部署日期：2026-12-06
- 发布包：`vben-2c2g-20261206-234323.tar.gz`
- 当前 release：`/opt/vben/releases/vben-2c2g-20261206-234323`
- 当前软链：`/opt/vben/current`
- 上传临时目录：`/home/ubuntu/vben-upload`
- Nginx 主配置：`/etc/nginx/nginx.conf`，备份 `/etc/nginx/nginx.conf.bak`
- systemd：`vben-api.service`、`vben-api-migrate.service`
- 验证：后端 38 个测试通过，前后端类型检查通过；本地 Playwright 登录页无 page error；服务器登录、动态菜单和系统管理页面已跑通。
- git：`3b9066c feat(deploy): add 2C2G single-server demo deployment`，尚未 `push`。

仍需处理：

- 腾讯云安全组只放行 22/80。数据库和 Redis 已确认仅监听 `127.0.0.1`。
- API 监听已改为 `HOST` 可配、默认 `127.0.0.1`；用新发布包替换后执行 `ss -tlnp | grep 5320` 确认不再监听 `0.0.0.0`。
- 数据库、Redis、JWT 和默认账号密码均为演示值，公开前必须轮换或禁用。
