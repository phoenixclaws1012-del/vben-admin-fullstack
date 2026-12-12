# menu

菜单：目录/菜单/按钮的树形维护、权限码、回收站与变更影响分析；当前用户可见菜单查询。

## 涉及的表

| 表名             | 实体              |
| ---------------- | ----------------- |
| `sys_menu`       | `MenuEntity`      |
| `sys_menu_trash` | `MenuTrashEntity` |

## 对外接口

- `system/menu` 前缀：`list`、创建、更新、删除、`sort`、`trash`、`trash/:id/restore`、`trash/:id`、`/:id/impact`、名称/路径校验。
- `menu` 前缀：`GET /menu/all`（当前用户可见菜单）。
- 导出服务：`MenuService`。

## 依赖

- `DataScopeModule`：管理接口走数据范围守卫；服务内另读 `sys_role`、`sys_user` 仓库做影响分析。

## 已知坑

- 删除菜单级联删除子菜单，进回收站后可恢复；回收站记录彻底删除后不可恢复。
- 权限码变更直接影响按钮可见性；菜单名称、路由地址需唯一。
