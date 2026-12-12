# users

用户域：系统用户的增删改查、批量操作、导入导出、重置密码与负责人部门绑定。

## 模块 / 目录

- `UsersModule`：注册 controller / service，导出 `UsersService`。
- `UsersService`：用户 CRUD、批量改部门 / 岗位 / 状态、导入导出、密码重置、负责人部门。

## 涉及的表

- `sys_user`：用户主表（账号、姓名、部门、角色编码、岗位、状态、密码与改密标记）。
- 只读 `sys_dept`、`sys_role`、`sys_post`：列表与表单回填名称。

## 对外接口

- `system/user`：列表、`options`、详情、创建、更新、删除、`reset-password`、批量删除 / 部门 / 岗位 / 状态、`import`、`export`、导入模板、历史记录与导出、负责人部门；导出 `UsersService`。

## 依赖与已知坑

- 依赖 `DataScopeModule`（过滤与越权校验）、`MenuModule`（权限集合校验）、`LogModule`（留痕）、`SystemConfigModule`（密码策略）、`TransferModule`（导入导出任务）。
- 密码字段 `select: false`，登录校验等场景必须显式 `addSelect` 带出。
- 随机初始密码只在创建响应返回一次；管理员创建 / 重置后 `mustChangePassword` 强制首登改密。
