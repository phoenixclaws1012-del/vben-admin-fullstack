# posts

岗位域：岗位字典的增删改查、编码校验与岗位成员查询。岗位只做组织画像，不参与权限判断。

## 模块 / 目录

- `PostsModule`：注册 controller / service，导出 `PostsService`。
- `PostsService`：岗位 CRUD、编码唯一校验、成员列表与启用选项。

## 涉及的表

- `sys_post`：岗位主表，`code` 全局唯一。
- 只读 `sys_user`（按 `post_ids` 查成员）与 `sys_dept`（部门名称回填）。

## 对外接口

- `system/post`：列表、创建、更新、删除、`code-exists`、`:id/members`、`options`；导出 `PostsService`。

## 依赖与已知坑

- 依赖 `DataScopeModule`：岗位为全局配置，写操作与列表要求全部数据范围。
- 岗位不承载权限：用户角色才决定菜单与权限码，岗位仅展示画像。
- `options` 同时放行用户新增 / 编辑权限，供用户表单选择岗位。
