# misc

杂项与演示：运行状态页、状态码/测试接口、通用附件上传、高级表格演示数据。

## 涉及的表

暂无；上传文件登记到 `sys_file`（`files` 模块）。

## 对外接口

- 根路径：`GET /`、`GET /status`、`GET/POST /test`、`GET /demo/bigint`、`POST /upload`。
- `table` 前缀：`GET /table/list`（演示表格分页）。
- 无导出服务。

## 依赖

- `FilesModule`：通用上传复用文件服务与引用计数。

## 已知坑

- 多数接口为演示/调试用途，`/test`、`/status`、`/demo/bigint` 不接业务逻辑。
- 上传默认 `bizType` 为 attachment，返回绝对 URL 以兼容编辑器回显。
