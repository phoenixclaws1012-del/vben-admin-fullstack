# online

在线用户域：Redis 会话的只读列表与强制下线，不落业务表。

## 模块 / 目录

- `OnlineModule`：注册 controller / service，import `AuthModule`、`DataScopeModule`。
- `OnlineService`：会话筛选、部门名称回填、单会话 / 全会话强制下线。

## 涉及的表

- 无自有表。会话数据来自 Redis（`SessionService`）；只读 `sys_dept` 做部门名称回填与部门下级过滤。

## 对外接口

- `system/online/list`（分页在线用户）、`system/online/:sid`（下线单会话）、`system/online/user/:userId`（下线全部会话）；未导出 service。

## 依赖与已知坑

- 依赖 `AuthModule`（注入 `SessionService` 读写 Redis 会话）与 `DataScopeModule`（数据范围守卫，要求全部数据范围）。
- 不能下线当前会话，也不能下线当前登录账号的全部会话，controller 直接拦 400。
- 闲置判定不依赖巡检任务：巡检未运行时，闲置会话不计为在线。
