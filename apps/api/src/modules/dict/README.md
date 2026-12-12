# dict

字典：字典类型与字典数据的 CRUD、前台启用字典读取、导入导出与缓存版本管理。

## 涉及的表

| 表名            | 实体             |
| --------------- | ---------------- |
| `sys_dict_type` | `DictTypeEntity` |
| `sys_dict_data` | `DictDataEntity` |

## 对外接口

- `system/dict` 前缀：类型/数据列表与增删改、编码校验、导入导出、模板下载、刷新缓存。
- `dict` 前缀：`GET /dict/all`、`GET /dict/data`、`GET /dict/version`（前台读取）。
- 导出服务：`DictService`。

## 依赖

- `DataScopeModule`：管理接口走数据范围守卫；`TransferModule`：导入导出任务入队。

## 已知坑

- 前台字典结果缓存 60 秒；变更后递增 `dict:version` 并清缓存，前端按版本号判断是否刷新。
- 导入要求编码已存在，同编码同键值更新；导入导出走异步任务，不在本模块落临时表。
