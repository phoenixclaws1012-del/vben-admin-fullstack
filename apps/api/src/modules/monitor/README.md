# monitor

服务监控域：CPU、内存、磁盘、进程与运行节点信息，数据库与 Redis 连通性探测，另带 CSV 线程池指标。只读接口。

## 模块 / 目录

- `MonitorModule`：注册 controller 与 service，import `DataScopeModule`。
- `MonitorService`：采样与快照：CPU 时间片差值、内存、磁盘、Node 信息、DB/Redis 探测、历史采样落 Redis。

## 涉及的表

- 无自有表。数据库只执行 `SELECT 1` 与 `pg_stat_activity` 探测；历史采样存 Redis 键 `cache:monitor:samples`。

## 对外接口

- `system/monitor/history`（采样历史）、`system/monitor/server`（当前快照）；未导出 service。

## 依赖与已知坑

- 依赖 `DataScopeModule`：接口挂 `DataScopeGuard`，两端点均要求全部数据范围；DB 走全局 `DataSource`，Redis 走 `RedisService`，线程池统计读自 `csv-engine`。
- DB / Redis 探测失败返回 `connected=false` 并带错误信息，不抛异常，避免监控页整体不可用。
- 历史采样固定保留 60 个点、1 小时过期；CPU 首次请求用负载估算，第二次起按两次采样差值计算。
