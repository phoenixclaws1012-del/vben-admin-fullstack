# data-scope

数据权限横切域：按角色数据范围解析可见部门集合，提供列表过滤、越权校验、请求级缓存与守卫 / 装饰器。被系统域与 Agent 域各业务模块 import。

## 模块 / 目录

- `DataScopeService`：解析范围、拼接用户查询条件、部门 / 用户访问断言；模块导出 `DataScopeService`、`DataScopeGuard` 与 `@RequireGlobalScope()` / `@RequireDeptScope(param)` 装饰器。
- `DataScopeGuard`：读取装饰器元数据做前置校验；拦截器 `ScopedListInterceptor`、`DataScopeContextInterceptor` 做列表行级回填与请求作用域。

## 涉及的表

- 无自有表。解析结果只依据当前登录用户及其角色集合；范围计算用原始 SQL 读角色与部门域的数据（`sys_role.data_scope` / `dept_ids`、`sys_dept.pid` / `leader_id`），不 import 任何业务实体。

## 行为契约

- 六档范围：全部数据、自定义部门、本部门、本部门及以下、仅本人、本人负责的部门。
- 多角色取并集：任一角色为全部数据即可见全部；否则合并部门集合，只要存在部门范围就不退化为仅本人。
- 同一请求内按用户维度缓存；部门范围之外始终允许看到本人；无角色或部门为空时退化为仅本人；`super` 角色直通全部。

## 已知坑

- 自定义部门只取勾选部门本身，不含下级；需要下级请选「本部门及以下」。
- 范围只约束列表与单条访问；跨部门移动用户 / 部门时目标不在范围内返回 403。
