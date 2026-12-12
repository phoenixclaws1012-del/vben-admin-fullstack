# csv

CSV 能力域：纯函数解析 / 序列化与 worker 线程池，供导入导出、日志、字典等模块复用。不是 Nest 模块，无 controller 与自有表。

## 模块 / 目录

- `csv-core.ts`：引号转义、行解析、行数统计、序列化、超长行扫描（含 BOM 处理）。
- `csv-engine.ts`：线程池管理、异步解析 / 序列化、流式读写与池指标。
- `csv-worker.ts`：线程内任务执行：计数、解析、序列化、流操作。

## 涉及的表

- 无自有表；不读写业务表。

## 对外接口

- 无 HTTP 接口。导出 `parseCsvText` / `serializeCsv` / `countCsvRows` / `CsvRowParser` 等纯函数，以及 `parseCsvAsync` / `serializeCsvAsync` / `openCsvStream` / `readCsvRows` / `getCsvWorkerStats`。

## 依赖与已知坑

- 无模块依赖；被 `users`、`log`、`dict`、`transfer`、`monitor` 注入复用。
- 单行超过 16KB 在入队前拒绝，防止异常行撑爆内存；线程池默认 2 线程，单任务 60s 超时。
- 超长行扫描按物理换行切分，引号内换行也会被当作行边界——这正是要拦的超长行。
