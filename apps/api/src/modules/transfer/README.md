# transfer

导入导出中心域：任务记录、结果文件与错误文件下载，失败行重试；后台由 worker 异步执行原解析 / 导出逻辑。

## 模块 / 目录

- `TransferModule`：任务记录与下载接口，导出 `TransferService`。
- `TransferWorkerModule`：后台 worker，单独成模块，避免反向依赖 users / log / dict 形成循环。
- `TransferService` / `TransferWorkerService` / `transfer-storage.util.ts`：任务落库、异步执行、文件留存与清理。

## 涉及的表

- `sys_transfer_task`：任务主表（类型、模块、状态、条数、文件路径、错误明细密文、过期时间、重试次数）。

## 对外接口

- `system/transfer`：`list`、`detail/:id`、`:id/download`、`:id/error-file`、`:id/errors`、`:id/retry-failed`；导出 `TransferService`，被 `users`、`log`、`dict` 复用。

## 依赖与已知坑

- 依赖 `DataScopeModule`（要求全部数据范围）；worker 侧依赖 `UsersModule`、`LogModule`、`DictModule`；解析序列化复用 `csv`，加解密复用 `config` 工具。
- 失败明细含初始密码，`error_payload` 加密存储；预览接口只返回脱敏字段。
- 重试只重新入队失败行，不重跑整份任务；结果 / 错误文件到期后清理。
