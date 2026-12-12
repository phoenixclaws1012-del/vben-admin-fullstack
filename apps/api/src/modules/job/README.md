# job

定时任务：任务配置、启停、立即执行、执行记录，以及多实例下的分布式调度与执行锁。

## 涉及的表

| 表名          | 实体           |
| ------------- | -------------- |
| `sys_job`     | `JobEntity`    |
| `sys_job_log` | `JobLogEntity` |

## 对外接口

- `system/job` 前缀：`list`、`handlers`、`logs`、创建、更新、删除、`/:id/run`、`/:id/status`。
- 导出服务：`JobService`、`JobLockService`。

## 依赖

- `AuthModule`：复用会话服务（清理类处理器）。
- `DataScopeModule`：管理接口走数据范围守卫。

## 已知坑

- 调度每 20 秒一轮，按分钟键在本地与 Redis 双重去重，再抢执行锁；多实例同任务同一分钟只执行一次。
- cron 表达式先经 `cron.util.ts` 校验；执行日志写 `sys_job_log`，长任务期间其他实例跳过。
