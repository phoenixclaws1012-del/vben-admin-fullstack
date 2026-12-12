# agent

Agent 平台域：会话、上下文、runtime、路由、trace，以及定义 / 模型 / 工具 / 评测 / 配额 / 重放。不认识任何具体 Agent 业务。

## 模块

| 模块 | 职责 |
| --- | --- |
| `AgentModule` | 入口，只汇总 imports / exports |
| `AgentEntitiesModule` | 14 张表的 `TypeOrmModule.forFeature`，各 feature 统一 import |
| `AgentCoreModule` | 运行时 provider：runtime、context、session、router、quota、trace、artifact、stream-hub |
| `AgentDefinitionModule` | 定义与版本、发布/下线、模型供应商配置、发布前评测 |
| `AgentChatModule` | SSE 对话、附件、断线续流、运行重放 |
| `AgentEvalModule` | 评测接口（逻辑复用 Definition 模块） |
| `AgentModelModule` | 模型配置解析（`AgentModelResolverService`，供知识库复用）与连通性测试 |
| `AgentToolModule` | 工具列表、引用、只读试运行（实现与指标在 `modules/agent-tools`） |
| `AgentTraceModule` | run / span 列表、汇总、导出、重放入口 |
| `AgentFeedbackModule` | 运行反馈提交、按数据范围筛选、处理状态与质量汇总 |

## 目录

`definition/ model/ tool/ eval/ feedback/ chat/ trace/ artifact/ core/` 放 controller 与 service；`runtime/ context/ session/ router/ quota/ replay/` 放纯能力；`entities/ dto/` 放表和请求体。

## 约定

- 根目录只放 `agent.module.ts`、`agent-entities.module.ts` 与 `core/`；controller / service 一律进 feature 子目录（`check:structure` 会拦）。
- 新增 feature：建子目录 + `x.module.ts`，controller 与 service 同层，测试同名放一起，再把模块挂到 `agent.module.ts`。
- 其他业务域不要 import 这里的实体；用 `AgentModule` 导出的 service。
