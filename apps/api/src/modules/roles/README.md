# roles

角色域：角色 CRUD、复制、成员查询、权限对比，以及数据范围（部门范围）变更记录。

## 模块 / 目录

- `RolesModule`：注册 controller / service，导出 `RolesService`。
- `RolesService`：角色与权限、成员、复制、权限对比、范围变更留痕。

## 涉及的表

- `sys_role`：角色主表（编码、名称、权限集合、数据范围与自定义部门）。
- `sys_role_scope_log`：数据范围与自定义部门变更记录（操作人、新旧值、角色名快照）。
- 只读 `sys_user`、`sys_dept`、`sys_menu`：成员与权限回填。

## 对外接口

- `system/role`：列表、`all`、创建、更新、删除、`:id/copy`、`:id/users`、`compare`、`:id/scope-logs`；导出 `RolesService`。

## 依赖与已知坑

- 依赖 `DataScopeModule`：全局配置类接口，写操作要求全部数据范围。
- 内置 `super` 角色不可复制、不可删除，状态强制启用。
- 仍被用户引用的角色不可删除；范围变更只记 `dataScope` 与部门列表，改名 / 权限调整走操作日志。
