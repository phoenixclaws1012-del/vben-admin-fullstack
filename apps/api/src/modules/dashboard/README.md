# dashboard

仪表盘：聚合系统运营概况与个人工作台数据；面向所有登录用户，不设权限码。

## 涉及的表

暂无自有实体；通过 `forFeature` 读取 `sys_user`（用户表在 `users` 模块）。

## 对外接口

- `system/dashboard` 前缀：`GET /system/dashboard/overview`、`GET /system/dashboard/mine`。
- 无导出服务。

## 依赖

- `AuthModule`：复用会话服务判断登录态。
- `NoticeModule`：工作台公告。
- `DataScopeModule`：概况按当前用户数据范围聚合。

## 已知坑

- 概况结果缓存 60 秒，首页允许短延迟；工作台只返回当前用户自己的数据。
- 趋势、分布、最近操作的回看天数与条数在 `dashboard.service.ts` 顶部常量。
