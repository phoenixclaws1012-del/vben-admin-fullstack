# cache

缓存管理：按白名单分组统计 Redis 键数量，并清理允许清理的分组；不暴露全量 key。

## 涉及的表

暂无。

## 对外接口

- `system/cache` 前缀：`GET /system/cache/groups`、`POST /system/cache/clear`。
- 无导出服务。

## 依赖

- `DataScopeModule`：接口走全局数据范围校验。
- Redis（`RedisService`）：分组匹配与清理。

## 已知坑

- 字典、参数、会话分组标记为不可清理，避免误清登录态与业务配置。
- 单次清理键数上限 10000，UNLINK 分批 200；清理操作日志由全局拦截器记录。
