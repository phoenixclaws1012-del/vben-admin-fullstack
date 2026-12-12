# agents

业务 Agent 配置域：统计 Agent 的定义种子、系统提示词、工具白名单与路由关键词，以及路由评测集。不是 Nest 模块，无 controller 与自有表。

## 模块 / 目录

| 文件 | 职责 |
| --- | --- |
| `statistics/agent.config.ts` | Agent 配置记录：key、名称、描述、提示词、模型、工具白名单、路由关键词、步数与预算 |
| `statistics/prompt.ts` | 系统提示词：角色、边界与输出约束，不写表名与 SQL |
| `statistics/tools.ts` | 工具 key 白名单与路由关键词，与 `sys_agent_tool.key` 对齐 |
| `statistics/eval/statistics.golden.jsonl` | 路由评测集，与迁移演示数据同源 |

## 涉及的表

- 无自有表。配置是 `sys_agent_definition` 的种子来源；工具白名单对应 `sys_agent_tool`，评测用例对应 `sys_agent_eval_case`。

## 对外接口

- 无 HTTP 接口；运行时只按 key 读配置，不认识「统计」这个业务名。工具实现在 `agent-tools`，被迁移脚本与路由评测读取。

## 已知坑

- 提示词不复述取数口径与表名 / SQL，口径由指标目录与工具决定，避免提示词漂移。
- 工具白名单只决定交给模型哪些工具，改配置改不了工具实现。
