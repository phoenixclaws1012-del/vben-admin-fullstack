# files

文件：本地存储、元信息治理、引用计数与临时文件清理；供头像、附件、富文本等业务复用。

## 涉及的表

| 表名       | 实体         |
| ---------- | ------------ |
| `sys_file` | `FileEntity` |

## 对外接口

- `system/file` 前缀：`upload`、`list`、`/:id/download`、`/:id/reference`、`cleanup`、删除。
- 导出服务：`FilesService`、`FileStorageService`。

## 依赖

- `DataScopeModule`：管理接口走全局数据范围守卫。
- `SystemConfigModule`：读取上传大小等参数配置。

## 已知坑

- 引用计数大于 0 时禁止删除；业务模块通过 `adjustReference` 绑定/解绑。
- 写库失败回滚磁盘文件；长期未引用的临时文件可按天清理，大小限制由参数配置决定。
