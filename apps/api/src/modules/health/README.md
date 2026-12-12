# health

健康检查：基于 Terminus 的探针与 TypeORM 数据库连通性检查，供部署与负载均衡探活。

## 涉及的表

暂无。

## 对外接口

- `health` 前缀：`GET /health`（公开，标注 `@HealthCheck()`）。
- 无导出服务。

## 依赖

- `TerminusModule`：健康检查编排。
- `TypeOrmModule`：数据库探针。

## 已知坑

- 目前只探测数据库连接，不检查 Redis 等其他依赖。
