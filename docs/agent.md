# Agent 接入规范（P1 实现说明）

> 规范原文：<https://my.feishu.cn/docx/TJX5dAYtro0CgGxnhKIcxAMcnwc>
> 本文只描述 P1 已落地的“统计 Agent 最小可用 runtime”，口径与规范第 2、4、5、6、9、10、13 章一致。

## 1. 分层

```
apps/api/src/modules/
├── agent/          # 平台层：不认识任何具体 Agent
│   ├── session/         # Redis 热态 + PG 真相
│   ├── context/         # 8k 预算组装、摘要
│   ├── runtime/         # LangGraph 编排、超时、预算、降级、数值溯源、UI 胶水
│   ├── router/          # 规则优先，小模型兜底
│   ├── trace/           # run / span 落库
│   └── chat/            # UIMessageStream 接口
├── agent-tools/         # 数据工具（SQL 守卫、数据范围、只读连接池）
└── agents/statistics/   # 唯一的具体 Agent：配置 + 提示词 + 工具清单 + 评测集
```

- **Agent 是配置记录**（`sys_agent_definition`），不是 Nest 模块；新增 Agent 只在 21801 加一条定义，发布后自动进入统一工作台的路由候选，不需要新菜单或新会话入口。
- 已发布版本不可原地改：编辑时派生下一个 `draft` 版本，发布后才生效；会话创建时锁定 `agent_key + agent_version`，后续消息不再重新路由。
- 规则路由关键词存 `routing_keywords`，runtime 不出现具体 Agent 名；新会话才路由，老会话按锁定版本继续。
- `agent` 与 `agent-tools` 的源码里不出现 `statistics` 之类的具体名字；统计相关字面量只存在于 `modules/agents/statistics`。
- 子 Agent 只能以 **agent-as-tool** 的形式暴露给父 Agent，**最多一层委派**，不做多级编排。
- LLM 编排统一用 LangChain（`@langchain/core` / `@langchain/openai`）+ LangGraph（`StateGraph` 的 agent ↔ tools 循环）；knowledge 的向量与查询扩展也走 LangChain。
- AI SDK 只保留在「返回消息」的胶水层：运行时产出文本/工具事件，由 `runtime/ui-stream.ts` 翻成 useChat 认的 UI Message chunks，前端 `useChat` 不感知编排实现。
- 不做 Supervisor 自主规划；知识库按规范以 `search_knowledge` 工具接入。

## 2. 一次对话的时序

1. `POST /api/agent/chat`：鉴权 → 新会话路由 / 老会话按锁定版本取定义 → 落库用户消息 → 读 Redis `state / recent`。
2. 路由只发生在新建会话：`agent/router` 按 `routing_keywords` 打分，唯一最高分直接命中；无命中或并列才调小模型（1200ms 超时），失败退回规则第一名并标记 `degraded`。老会话的 route span 记 `matchedBy=session`。
3. 查询改写：老会话拿到 `state.facts / summary / lastConclusion / 最近 4 条历史` 后，把追问改写成自包含问题；优先 `AGENT_ROUTER_MODEL`，不可用退回当前 Agent 主模型；1000ms 超时、空输出或非法输出一律沿用原文，并写 `rewrite` span。
4. 上下文：system + 工具目录 + 指标目录 + 长期记忆 + 摘要 + 槽位 + 最近 N 轮，按 8k 预算组装，超预算丢最老轮次。
5. 运行时：LangGraph `StateGraph`（agent 节点调 `ChatOpenAI.bindTools`，tools 节点用 `ToolNode` 执行），到 `maxSteps` 收敛；期间写 `data-stage`、`data-artifact`，工具结果强制过数值溯源。增量文本、工具入参与结果由 `AgentUiStream` 翻成 useChat 的 UI chunks。
6. 结束：落库助手消息、artifact、run/span，刷新 Redis 热态，并向客户端补 `finish`。

## 3. 会话与上下文

| 关注点 | 实现 |
| --- | --- |
| 真相 | PostgreSQL：`sys_agent_session` / `sys_agent_message` / `sys_agent_artifact` |
| 热态 | Redis：`state`（槽位/摘要/模型）、`recent`（最近 6 条消息，list）、`lock`（同会话串行） |
| 上下文预算 | 默认 8000 token；静态部分 31.25%、摘要 10%、最近轮次 15%，其余留给工具与输出 |
| 摘要触发 | 轮次 > 12 **或** 估算 token > 6000，异步滚动摘要，原消息仍全量留在 PG |
| 查询改写 | 有历史/槽位才跑；1000ms 超时沿用原文；改写结果只进本轮上下文，PG 保留用户原话 |
| 工具结果 | 不进历史上下文，只保留结论与溯源片段，避免预算被表格撑爆 |
| 同一会话并发 | Redis `setIfAbsent` 抢锁，抢不到返回 409，避免两条流写乱消息序号 |
| 版本锁定 | 会话创建时落 `agent_key + agent_version`；老会话不因新版本发布或路由变化而切换 Agent |

Redis 丢数据不影响正确性：`session.state` 与消息表可回填热态，最坏是丢一次摘要缓存。

## 4. 工具与数据安全

工具共 6 个：5 个 read（`search_metrics`、`describe_metric`、`query_metric`、`render_chart`、`search_knowledge`）+ 1 个 interactive（`clarify`）。工具试运行（干跑上下文）只允许 read 类工具，interactive 工具不参与后台试运行。

- 连接池：独立只读账号，`default_transaction_read_only=on`，`statement_timeout` 默认 5000ms，`max=5`，单次最多 200 行（`LIMIT` 由构造器强制拼接，模型无法覆盖）。
- SQL 守卫：表白名单 + 函数白名单，拒绝多语句、子查询、注释、`pg_*` 系统表与写关键字。
- 数据范围：在 SQL 层注入 `dept_id = ANY(...)` / `create_by = $n` 片段；无任何范围时拼 `FALSE`，不做“查完再过滤”。
- 数值溯源：回答中的每个数字必须能在本轮工具输出里找到原值，找不到就不允许出现；图表的 series 直接来自工具结果。
- 失败只回 `NO_DATA / PERMISSION_DENIED / UNAVAILABLE` 三类安全文案，原始堆栈与 SQL 只进日志和 trace 的 `detail`（不下发前端）。

### 发布门槛

`POST /api/agent/definition/:id/publish` 在改 `status` 前同步跑该 `agent_key` 的 `sys_agent_eval_case`。当前 P1 校验指标选择：用例 `expected_metrics` 必须命中指标目录的同义词打分结果；启用用例数 > 0 且通过率低于 85% 返回 422，不落发布态。没有启用用例时放行并打 warning，方便新 Agent 先发布再补评测；统计 Agent 已带 5 条用例。

## 5. 降级语义

| 场景 | 行为 | 标记 |
| --- | --- | --- |
| 规则无命中且小模型失败 | 用规则第一名继续 | `degraded=true`，router span 记 `fallback` |
| 主模型不可用/超时 | 切 `fallback_model` | `degraded=true`，run 记 `fallback` 次数 |
| 备用模型也不可用 | 中止，返回 `UNAVAILABLE` | `degraded=true`，不外泄错误原文 |
| 工具无数据 | 让模型改用 `clarify` 或明说没有数据 | `NO_DATA` |
| 越权取数 | SQL 层拒绝并返回空结果 + 拒绝文案 | `PERMISSION_DENIED`，错误写入 run/span |

## 6. 流式接口

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| POST | `/api/agent/chat` | 发消息，SSE 返回 AI SDK UIMessageStream；响应头带 `x-agent-run-id`、`x-agent-session-id`、`x-agent-key`、`x-agent-name` |
| GET | `/api/agent/chat/:sessionId/stream?runId=` | 断线续流；已结束则回放终态后关闭 |
| POST | `/api/agent/chat/:sessionId/stop` | 真正停止：置 Redis 停止标记 + abort 控制器，run 落 `stopped` |
| GET | `/api/agent/session/list` | 会话列表 |
| GET | `/api/agent/session/:id/messages` | 历史消息（含 artifact 引用） |
| GET | `/api/agent/artifact/:id` | artifact 内容 |

自定义 data part：`data-stage`（阶段条，transient）、`data-artifact`（图表/表格）。业务错误走 `data-error`，前端按 code 显示统一文案。

停止不是“断开连接”：断流后 runtime 仍会跑完并写库；`stop` 会中断模型与工具调用，把 run 标记为 `stopped`，避免后台继续烧 token。

## 7. Trace

`sys_agent_run` 一次请求一行：`trace_id`、`agent_key/version`、`route_matched_by`、`status`、`steps`、`input_tokens/output_tokens`、`cost`、`degraded`、`error_code`、耗时。
`sys_agent_span` 记录树：`run → agent → llm / tool`，字段含 `parent_id`、`kind`、`name`、`started_at/finished_at`、`usage`（含 `cachedInputTokens`）、`cost`、`degraded`、`detail`（jsonb）。

成本按 `未命中输入 × price_in + 命中缓存输入 × price_cached_in + 输出 × price_out` 折算；`price_cached_in=0` 时回落到 `price_in`，避免把缓存命中算成免费。
前端 219 页面按 run 展开 span 树；每个请求都有 `traceId`，日志与 span 用同一个值串联。

## 8. 前端

`views/agent/workspace` 是所有 Agent 的唯一会话入口，使用 `@ai-sdk/vue` 的 `useChat` + `DefaultChatTransport`：

- 不按 Agent 拆页面；请求由后端 `router` 在已发布定义里选择，响应头回传 `x-agent-key/name` 供界面显示；
- 新增 Agent 只新增定义并发布，工作台自动可见，不需要新增菜单、路由或会话入口；已打开的会话仍走创建时锁定的 Agent 版本，要换 Agent 需新建会话；
- 21801 的主模型、兜底模型从 21804 模型管理选择，工具白名单从 21802 工具注册表多选；

- `data-stage` 驱动阶段条，`data-artifact` 触发图表/表格渲染；
- 工具调用展示参数与结果，`needsApproval` 的工具走审批卡片，`addToolApprovalResponse` 回传；
- 断线用 `resumeStream()` 续流（transport 配 `prepareReconnectToStreamRequest`），停止按钮调独立 stop 接口；
- 图表用 ECharts，数据只取 artifact/工具结果，不在前端算数。

配置页 21801–21804 与运行页 219 都是标准列表页：必须标 `@GlobalList()`，工具栏用 `@/components/table-toolbar.vue`（文字按钮在左、圆形图标在右，导入导出走右上角圆形按钮）。

## 9. 本地运行

1. 迁移：`pnpm --filter @vben/api migration:run`（生产先备份，禁止 `DB_SYNCHRONIZE=true`）。
2. 只读库账号：配置 `AGENT_DB_HOST/PORT/USER/PASSWORD/NAME`，账号只授 `SELECT`。
3. 模型网关：配置 `AGENT_MODEL_API_KEY`，或在 21804 的「供应商与密钥」里填供应商密钥（加密存 `api_key_cipher`）。未配置时模型工厂按 `UNAVAILABLE` 降级，接口不会 500。
4. Redis：`AGENT_*` 之外的 `REDIS_*` 与主应用共用。

## 10. 验收对照

| 指标 | 落点 |
| --- | --- |
| 选对率 ≥ 85% | `modules/agents/statistics/statistics-routing.spec.ts` + `eval/statistics.golden.jsonl`（50 条，当前 100%）；发布前再用库内 5 条用例复跑 |
| 发布前跑 golden set | `eval/agent-evaluation.service.ts` + `agent-definition.service.ts` 的 `publish` 门槛；低于 85% 拒绝发布 |
| 数值 100% 来自工具 | `runtime/numeric-provenance.ts` + 图表数据只取工具结果 |
| 单次上下文 6–8k | `context/context-builder.ts` 预算裁剪，run 记 `estimated_tokens` |
| 越权用例 0 通过 | `agent-tools/metric/metric-scope-sql.ts` + 只读账号；越权查询返回空 |
| 失败不外泄原始错误 | `runtime/error-mapper.ts` 三码映射 |
| 每个请求有 traceId | `chat.service.ts` 生成并写入响应头、run、span、日志 |

## 11. 已知边界 / 待办

- 越权取数返回 `PERMISSION_DENIED`，错误写入 run/span；Agent 配置变更由独立审计模块写入 `sys_agent_audit_log`（before/after 字段级 diff，见 [`api/agent.md`](./api/agent.md) §11）。全局 `sys_log` 拦截器仍只覆盖 `/system/*`、`/user/profile`、`/auth/password`，`/api/agent/*` 不进 `sys_log`，两套日志口径不同。

## 12. P0 后的能力边界（Agent 管理台）

以下能力仅存在于 Agent 管理台（定义、工具、指标、模型配置页与运行记录页），属于 Agent 配置与运维操作，**不是平台通用能力**，其他模块并未复用同一套机制：

- 评测用例 CRUD 与立即评测：用例新增 / 列表 / 更新 / 删除，以及对某一定义跑一次评测（不改变定义发布状态）。
- 版本生命周期：单版本删除、删除某 key 全部版本、下线（撤回已发布版本）。
- 复制为草稿：以某版本配置为模板派生新的草稿定义。
- 工具 / 模型引用反查：查看某个工具或模型被哪些 Agent 版本（draft + published）引用；模型被引用时禁止删除并返回逐版本明细。
- 工具只读试运行：干跑上下文执行 read 类工具，不写库、不发消息；interactive 工具不支持试运行。
- 变更记录审计：配置与运维操作写入 `sys_agent_audit_log`，支持按资源类型 / key / 操作人 / 时间范围查询。
- 每日配额限流：按单用户请求数、单用户 token、单 Agent 成本三类维度 Redis 计数，超限 429。

## 13. 本地验证

- `pnpm -F @vben/api agent:langgraph-smoke`：起一个本地假 OpenAI 兼容服务，验证 LangGraph 的「模型 → ToolNode → 再生成」循环、UI chunk 顺序与用量统计，不连库。
- `pnpm -F @vben/api build && pnpm -F @vben/api agent:live-check "本月新增用户有多少" [sessionId]`：走应用 DI 与库内真实模型（含 RAG），直连 postgres/redis，输出 chunk 序列、答案、用量与 runId；不带 sessionId 是新建会话，带 sessionId 可验证多轮改写。tsx/esbuild 不产出装饰器元数据，所以这条必须跑 `dist`。
