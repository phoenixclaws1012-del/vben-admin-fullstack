<div align="center">

# Vben Admin Fullstack

**基于 Vben Admin 5 与 NestJS 的高校 / 政企后台管理系统**

[![CI](https://github.com/phoenixclaws1012-del/vben-admin-fullstack/actions/workflows/ci.yml/badge.svg)](https://github.com/phoenixclaws1012-del/vben-admin-fullstack/actions/workflows/ci.yml) [![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE) [![Vue 3](https://img.shields.io/badge/Vue-3.5-42b883?logo=vue.js)](https://vuejs.org/) [![NestJS](https://img.shields.io/badge/NestJS-11-e0234e?logo=nestjs)](https://nestjs.com/) [![PostgreSQL](https://img.shields.io/badge/PostgreSQL-14-336791?logo=postgresql)](https://www.postgresql.org/)

</div>

在 Vben Admin 5 的前端骨架上，补齐了一套可运行的后端与业务闭环：JWT 认证、RBAC、五档数据权限、操作/登录日志、部门与字典管理，以及 CSV/XLSX 导入导出。前端不再对接 Mock，所有页面都走真实的 NestJS + PostgreSQL + Redis。

适合作为中后台全栈项目的参考实现，也可以直接作为高校、政企内部管理系统的起点。

## 界面

<p align="center">
  <img src="./docs/images/login.png" width="49%" alt="登录页" />
  <img src="./docs/images/users.png" width="49%" alt="用户管理" />
</p>

<p align="center">
  <img src="./docs/images/role-data-scope.png" width="72%" alt="角色权限与数据范围" />
</p>

## 功能

**认证与账号**

- JWT access token + httpOnly refresh cookie；refresh token 存在 Redis 中，登出、改密后立即失效。
- 登录失败锁定：同一账号 5 次、同一 IP 20 次，锁定 10 分钟。
- bcrypt 密码哈希；统一的密码强度规则；管理员新建用户或重置密码后，首次登录强制改密。

**RBAC 与动态菜单**

- 用户、角色、菜单、部门、字典的完整增删改查。
- 角色绑定菜单/按钮权限码；登录后按后端菜单生成动态路由。
- 前端 `v-access` 控制按钮显隐，后端权限守卫做最终校验，前端隐藏不等于后端放行。

**五档数据权限**

- 全部数据、自定义部门、本部门、本部门及以下、仅本人，多角色取并集。
- 列表查询按部门范围过滤；新增、编辑、删除会校验目标部门，越权直接 403。
- 已覆盖用户、部门、操作日志、角色列表与全局配置；角色、菜单、字典等全局配置要求“全部数据”范围。

**日志**

- 操作日志记录操作人、模块、动作、目标对象 ID、IP、耗时与结果，支持按数据范围过滤。
- 登录日志覆盖登录、登出、刷新，记录成功/失败、失败原因、IP、浏览器与操作系统。
- 日志列表与导出附带 IP 归属地：本机/内网本地判断，公网需 `IP_GEO_ENABLED=true` 开启在线解析（Redis 缓存 7 天）。
- 导出操作写审计日志（`action=export`，含筛选条件与导出条数）。
- 超过 `LOG_RETENTION_DAYS`（默认 180 天）的日志先归档到 `sys_log_archive` 再删除，归档表按 `LOG_ARCHIVE_RETENTION_DAYS`（默认 365 天）清理，日志页可打开「归档日志」抽屉查询。

**批量与导入导出**

- 用户 CSV/XLSX 导入：模板下载、逐行校验、部分成功、失败行号与原因回传，单次 200 条 / 5MB。
- 用户 CSV 导出：与列表共用筛选和数据权限，UTF-8 BOM，单次最多 5000 条。
- 用户批量启用、禁用、删除；角色成员清单、权限对比、角色复制。

**工程化**

- pnpm + Turbo Monorepo，前后端共享 `@vben/contracts` 类型。
- 严格 TypeScript；18 个 Jest 套件 / 94 个单测；15 个 API E2E（含六档数据权限矩阵）；4 个浏览器 E2E。
- GitHub Actions 覆盖类型检查、单测、构建、API E2E 与浏览器 E2E。

## 技术栈

| 层 | 技术 |
| --- | --- |
| 前端 | Vue 3.5、Vite 8、TypeScript 6、Ant Design Vue（antdv-next）、Pinia、Vue Router、Vben Admin 5 |
| 后端 | NestJS 11、TypeORM 0.3、class-validator、Swagger、JWT、bcrypt |
| 数据 | PostgreSQL 14、Redis 6 |
| 工程 | pnpm 11、Turbo、Jest、Vitest、Playwright、GitHub Actions |
| 部署 | Nginx + systemd + 本机 PostgreSQL/Redis（2C2G 单机），发布包不含源码 |

## 架构

```mermaid
flowchart LR
  B[浏览器] --> N[Nginx]
  N -->|静态资源| W[web-admin<br/>Vue 3 + Vben 5]
  N -->|/api 反向代理| A[NestJS API]
  A -->|TypeORM| P[(PostgreSQL 14)]
  A -->|refresh token / 登录锁定| R[(Redis 6)]
```

请求链路：

- 前端构建为静态资源，由 Nginx 托管；`/api` 反代到本机 `127.0.0.1:5320`。
- 登录成功后返回 access token，同时写入 httpOnly refresh cookie；后续请求用 `Authorization: Bearer`。
- 刷新与登出都走 refresh cookie，服务端校验 Redis 中的 token 记录，支持主动吊销。

目录结构：

```text
apps/
  web-admin/          Vue 3 前端（Vben Admin 5 布局、动态路由、权限指令）
  api/                NestJS 后端（auth、users、roles、menu、depts、dict、log、data-scope）
packages/
  contracts/          前后端共享的 DTO 与类型
  @core/              Vben 核心（UI、表单、布局、偏好）
  effects/            布局、弹窗、表格等业务效果组件
tests/
  e2e/                Playwright API E2E
  e2e-ui/             Playwright 浏览器 E2E
scripts/deploy/2c2g/  2C2G 发布包、Nginx、systemd
docs/                 部署、迁移、测试与模块进度文档
```

## 权限模型

### 认证

1. `POST /api/auth/login` 校验账号密码与锁定状态，签发 access token，写入 refresh cookie。
2. 业务接口由全局 JWT 守卫拦截；声明了权限码的接口再经过权限守卫。
3. access token 过期后，前端用 refresh cookie 换新 token；登出、改密会删除 Redis 中的 refresh 记录。

### 数据范围

| 值  | 范围         | 说明                       |
| --- | ------------ | -------------------------- |
| 1   | 全部数据     | 不限制部门                 |
| 2   | 自定义部门   | 使用角色上保存的 `deptIds` |
| 3   | 本部门       | 仅当前用户所属部门         |
| 4   | 本部门及以下 | 当前部门及所有子部门       |
| 5   | 仅本人       | 只能看到自己的数据         |

多角色取并集：任一角色是“全部数据”即可见全部；否则合并部门范围；只要存在部门范围，就不会退化成“仅本人”。

写操作同样受控：新增/编辑/删除用户、部门时，会先校验目标部门是否在当前操作人的范围内。角色、菜单、字典、全局配置属于全站数据，只有“全部数据”范围可以修改。

## 快速开始

### 环境要求

- Node.js `^22.18.0` 或 `^24.12.0`
- pnpm `>= 11`
- Docker（只用于本地 PostgreSQL 与 Redis）

### 启动

```bash
git clone https://github.com/phoenixclaws1012-del/vben-admin-fullstack.git
cd vben-admin-fullstack

corepack enable
pnpm install

# 启动本地 PostgreSQL(55432) 与 Redis(56379)
docker compose up -d postgres redis

# 后端环境变量
cp apps/api/.env.example apps/api/.env
```

开两个终端：

```bash
# 终端 1：API，http://127.0.0.1:5320
pnpm dev:api

# 终端 2：前端，http://localhost:5777
pnpm dev:admin
```

打开 `http://localhost:5777`，使用种子账号登录：

| 账号    | 角色       | 密码     |
| ------- | ---------- | -------- |
| `vben`  | 超级管理员 | `123456` |
| `admin` | 管理员     | `123456` |
| `jack`  | 普通用户   | `123456` |

> 种子密码只用于本地演示。任何可被公网访问的环境，都必须先修改默认密码，或直接禁用演示账号。

开发环境默认 `DB_SYNCHRONIZE=true`，启动时自动建表并写入种子数据；生产环境必须设为 `false`，改用迁移（见 [数据库迁移](./docs/migrations.md)）。

### 常用端口

| 服务       | 地址                             |
| ---------- | -------------------------------- |
| 前端 Vite  | `http://localhost:5777`          |
| API        | `http://127.0.0.1:5320/api`      |
| Swagger    | `http://127.0.0.1:5320/api/docs` |
| PostgreSQL | `127.0.0.1:55432`                |
| Redis      | `127.0.0.1:56379`                |

## 常用命令

| 命令 | 作用 |
| --- | --- |
| `pnpm dev:api` | 启动 NestJS（watch） |
| `pnpm dev:admin` | 启动前端 Vite |
| `pnpm build` | Turbo 构建全部包 |
| `pnpm build:server` | 只构建后端 |
| `pnpm check:type` | 全仓库类型检查 |
| `pnpm lint` | ESLint / oxlint / stylelint |
| `pnpm test:unit` | 前端 Vitest |
| `pnpm -F @vben/api test` | 后端 Jest（18 套件 / 94 用例） |
| `pnpm exec playwright test --config=playwright.e2e.config.ts` | API E2E（需 API 已启动） |
| `pnpm exec playwright test --config=playwright.ui.config.ts` | 浏览器 E2E（需前后端已启动） |
| `pnpm package:2c2g` | 生成 2C2G 部署包到 `release/` |

## 测试与 CI

CI 在 `.github/workflows/ci.yml` 中，push 到 `main` 或提交 PR 时执行：

1. 安装依赖并做 API / web / request 三个包的类型检查。
2. 运行后端 55 个单测。
3. 构建 API 与前端。
4. 启动真实 API，跑 9 个 Playwright API E2E。
5. 启动前端，跑浏览器 E2E：登录（含滑块）、用户新增/修改/删除、操作历史、登录日志。

失败时会上传 API 日志和 UI 测试结果，方便定位。

## 部署

当前采用 2C2G 单机部署：本地构建发布包，服务器只解压、执行迁移、重启 systemd 服务，不在服务器构建，也不在服务器跑容器。

```bash
pnpm package:2c2g
# 产物：release/vben-2c2g-<时间戳>.tar.gz
```

服务器侧包含 Nginx 静态站点 + `/api` 反代、systemd 托管 API、本机 PostgreSQL/Redis、迁移脚本与健康检查。

- [部署说明](./docs/deploy.md)
- [2C2G 部署与打包](./scripts/deploy/2c2g/README.md)
- [生产加固执行记录](https://my.feishu.cn/docx/CGscdQk8uo7FvZxbBJac3x6Qntf)

生产环境至少要做：替换数据库/Redis/JWT 密钥、`COOKIE_SECURE=true`、HTTPS、限制 CORS 来源、关闭 Swagger、配置备份与监控。

## 文档

| 文档 | 内容 |
| --- | --- |
| [系统管理模块实现进度](https://my.feishu.cn/docx/Ugckda021oHUbRxnOHGc5Wc7nYg) | 按模块的完成度、复评分与 P0/P1/P2 待办 |
| [系统管理接口](./docs/api/system.md) | 认证、用户、角色、菜单、部门、字典、日志的接口与参数 |
| [权限码与角色](./docs/permissions.md) | 权限码清单、种子角色矩阵、新增权限的完整流程 |
| [数据权限](./docs/data-scope.md) | 五档数据范围、多角色合并规则与示例 |
| [数据库迁移与初始化](./docs/migrations.md) | 迁移列表、新库/旧库升级、种子数据、回滚 |
| [测试说明](./docs/testing.md) | 单测、API E2E、浏览器 E2E 的运行与排查 |
| [生产部署说明](./docs/deploy.md) | 环境变量、启动顺序、CORS/Cookie、上线检查 |
| [模块问题修复记录](https://my.feishu.cn/docx/EVMMd0ZWdopJaIx6QIMcRlmtnDg) | 已修复问题与验证方式 |

## 已知限制

- 滑块验证仍在前端；服务端图形验证码已实现，通过 `CAPTCHA_ENABLED=true` 开启（默认关闭以兼容本地演示与自动化测试）；没有 SSO、多设备登录管理和密码历史校验。
- “自定义部门”只包含勾选的部门，不自动包含下级部门。
- 数据权限每次请求实时查询角色与部门，没有缓存，也没有抽成通用装饰器供新业务复用。
- 演示部署是单机 IP + HTTP，HTTPS、备份、监控尚未在服务器落地。

这些限制在 [实现进度文档](https://my.feishu.cn/docx/Ugckda021oHUbRxnOHGc5Wc7nYg) 中有更完整的说明，也是后续迭代的主要方向。

## License

[MIT](./LICENSE)

前端基于 [Vue Vben Admin](https://github.com/vbenjs/vue-vben-admin)（MIT）。Vben Admin 的版权归原作者所有；本仓库的后端、业务模块、测试与部署脚本为新增实现。
