# users

用户域：系统用户的增删改查、批量操作、导入导出、重置密码与负责人部门绑定。

## 模块 / 目录

- `UsersModule`：注册 controller 与各服务，导出 `UsersService`、`UsersImportService`、`UsersExportService`。
- `users.service.ts`：用户 CRUD、密码重置、登录/鉴权用的基础查询、角色与岗位校验、负责人部门。
- `users-query.service.ts`：列表、下拉选项、数据权限过滤与部门 / 角色 / 岗位名称回填；导出复用它的查询构造器。
- `users-batch.service.ts`：批量删除 / 调部门 / 设岗位 / 改状态，按行校验数据范围并允许部分成功。
- `users-import.service.ts`：CSV / XLSX 模板、逐行校验导入与失败明细。
- `users-export.service.ts`：按筛选条件分批导出 CSV，最多 5000 条。
- `users-view.ts` / `users-error.ts`：列表项脱敏映射与逐行异常文案提取。

## 涉及的表

- `sys_user`：用户主表（账号、姓名、部门、角色编码、岗位、状态、密码与改密标记）。
- 只读 `sys_dept`、`sys_role`、`sys_post`：列表与表单回填名称。

## 对外接口

- `system/user`：列表、`options`、详情、创建、更新、删除、`reset-password`、批量删除 / 部门 / 岗位 / 状态、`import`、`export`、导入模板、历史记录与导出、负责人部门；导出 `UsersService`、`UsersImportService`、`UsersExportService`。

## 依赖与已知坑

- 依赖 `DataScopeModule`（过滤与越权校验）、`MenuModule`（权限集合校验）、`LogModule`（留痕）、`SystemConfigModule`（密码策略）、`TransferModule`（导入导出任务）。
- 密码字段 `select: false`，登录校验等场景必须显式 `addSelect` 带出。
- 随机初始密码只在创建响应返回一次；管理员创建 / 重置后 `mustChangePassword` 强制首登改密。
