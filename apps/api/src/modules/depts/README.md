# depts

部门管理：部门树查询与维护、负责人变更记录、部门合并与拖拽排序。

## 涉及的表

| 表名                  | 实体                  |
| --------------------- | --------------------- |
| `sys_dept`            | `DeptEntity`          |
| `sys_dept_leader_log` | `DeptLeaderLogEntity` |

## 对外接口

- `system/dept` 前缀：`list`、创建、更新、删除、`merge`、`sort`、`/:id/leader-logs`。
- 导出服务：`DeptsService`。

## 依赖

- `DataScopeModule`：按部门数据范围校验。
- 服务内另读 `sys_user`、`sys_role` 仓库做归属与角色数据范围统计。

## 已知坑

- 合并部门在事务内迁移用户、子部门与角色自定义部门范围；目标不能是源部门下级，避免成环。
- 存在子部门或关联用户时拒绝删除；负责人变更单独记入 `sys_dept_leader_log`。
