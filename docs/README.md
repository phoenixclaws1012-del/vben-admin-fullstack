# 项目文档

| 文档 | 内容 |
| --- | --- |
| [代码地图](./code-map.md) | 按「要改什么」定位到文件：系统管理、Agent 运行时、知识库、前端页面 |
| [目录与模块化规范](./structure.md) | 前后端目录约定、页面模板、行数阈值与 `check:structure` |
| [生产部署说明](./deploy.md) | 生产环境变量、启动顺序、CORS/Cookie/Swagger、上线检查、回滚 |
| [数据库迁移与初始化](./migrations.md) | 迁移列表、新库/旧库执行顺序、种子数据、回滚、常见问题 |
| [测试说明](./testing.md) | 单测、API E2E、浏览器 E2E 的运行方式、CI 流程与失败排查 |
| [Agent 接口](./api/agent.md) | Agent 会话、定义、工具、指标、模型、评测与运行记录接口 |
| [2C2G 服务器部署](../scripts/deploy/2c2g/README.md) | 本地打包、手动上传产物、Nginx/systemd、内存调优 |

## 当前状态

- 系统管理主流程已完成：用户、角色、菜单、部门、岗位、字典、参数配置、文件管理、在线用户、通知公告、定时任务、服务/缓存监控、导入导出中心、工作台与运营概况、操作/登录日志、数据权限、前端权限。
- 最近新增（2026-12-09）：文件管理（`sys_file` + 存储抽象 + 引用计数 + 清理）、岗位管理（`sys_post` + 用户多岗位）、工作台接真实统计、菜单主题统一；此前已完成导入导出异步化、失败行重导、公告富文本清洗、菜单分组与管理员权限对齐。
- 后端 73 个测试套件、528 个用例通过（2026-12-12）；前端 11 个测试文件、109 个用例；39 个 API E2E、15 个浏览器 E2E 通过；前后端类型检查与生产构建通过。Agent 目前只有后端单测，没有 Agent 浏览器 E2E，现有 UI E2E 不覆盖 Agent 页面。
- 2026-12-12 目录规范收口：37 个实体统一进 `<module>/entities/`，`data-scope` 解耦业务实体，`knowledge` 的模型配置改走 `AgentModelResolverService`，27 个后端模块补齐 README，`check:structure` 新增实体位置 / 跨域引用 / README 三项检查。
- 已完成 2C2G 单机演示部署：Ubuntu 22.04、Nginx、PostgreSQL 14、Redis 6、Node 22。发布包与升级方式见 [部署说明](./deploy.md)。
- 公网 `http://SERVER_IP/` 仍是 IP + HTTP 演示环境；数据库、Redis、JWT 和默认账号密码仍为演示值，公开访问前必须轮换或禁用。
- 生产加固资产已写入仓库但未在服务器执行：`docker-compose.production.yml`、凭据生成、备份、健康检查、HTTPS Nginx 示例。
- CI 工作流 `.github/workflows/ci.yml` 已纳入 39 个 API E2E 和 15 个浏览器 E2E，并在公开仓库实际跑通。
- 当前部署方式：本地执行 `pnpm package:2c2g`，服务器只解压产物、执行迁移并启动；不使用容器，不在服务器构建。
- 根目录 `pnpm check:type` 已通过（41 个包）。
