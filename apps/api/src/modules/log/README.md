# log

操作日志：全局拦截器记录写操作，操作日志、登录日志与归档日志的查询、导出与清理。

## 涉及的表

| 表名              | 实体               |
| ----------------- | ------------------ |
| `sys_log`         | `LogEntity`        |
| `sys_login_log`   | `LoginLogEntity`   |
| `sys_log_archive` | `LogArchiveEntity` |

## 对外接口

- `system/log` 前缀：操作日志、登录日志、归档分页，两类导出，两类清空。
- 导出服务：`LogService`、`LoginLogService`。

## 依赖

- `DataScopeModule`：列表按数据范围过滤；`TransferModule`：导出任务入队。

## 已知坑

- 拦截器只覆盖 `/system/*`、`/user/profile`、`/auth/password`，`/api/agent/*` 不在内；登录日志与操作日志分表存储。
- 超保留期日志先归档再删除、归档失败不删原数据；导出上限 5000 行，IP 归属地默认关闭。
