# notice

通知公告域：管理端维护、发布与撤回站内信，记录每个用户的已读状态；`my` / `unread-count` / `read` 面向全部登录用户。

## 模块 / 目录

- `NoticeModule`：注册 controller / service，导出 `NoticeService`。
- `NoticeService`：草稿、发布、撤回、已读标记、未读计数与部门范围过滤。

## 涉及的表

- `sys_notice`：通知主表（标题、正文、类型、接收部门、状态、发布人快照）。
- `sys_notice_read`：已读记录，`(notice_id, user_id)` 唯一索引保证重复标记幂等。
- 只读 `sys_dept` 做部门及下级过滤；正文附件引用由 `FilesService` 同步。

## 对外接口

- `system/notice`：创建、列表、`my`、发布、撤回、`read`、`read-all`、未读数、更新、删除；导出 `NoticeService`。

## 依赖与已知坑

- 依赖 `DataScopeModule`（列表与写操作走数据范围守卫，管理端写操作要求全部数据范围）与 `FilesModule`（附件引用同步）。
- 已发布的通知不能直接修改，需先撤回再改；撤回后从站内信消失。
- 接收部门为空表示全员；勾选部门时 `includeChild` 决定是否含下级。
