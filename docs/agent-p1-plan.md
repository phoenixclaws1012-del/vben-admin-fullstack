# 统计 Agent P1 实施计划

> 依据：《Agent 接入规范 v1》第 2、4、5、6、9、10、13 章
> 仓库：`/Users/y2001/code/agent/vben`（Vben Admin Monorepo，NestJS + Vue3）
> 状态：P1 已实施，查询改写与发布门槛已补（2026-12-10）

## 0. 结论

P1 交付「一个 runtime + 一个统计 Agent」：`modules/agent` 提供会话、上下文、工具循环、路由、预算、降级与 trace；`modules/agents/statistics` 只是一个配置目录（`agent.config.ts` / `prompt.ts` / `tools.ts` / `eval/*.jsonl`），不是 Nest 模块；`modules/agent-tools` 提供 5 个只读工具（P1 当时的数量；后续新增 interactive 工具 `clarify`，当前共 6 个）。

对话链路：浏览器 `useChat` → `POST /api/agent/chat`（UIMessageStream）→ runtime 组装 brief → 工具读库（只读账号、SQL 层注入 data-scope）→ `data-stage` / `data-artifact` 回传 → run/span 落库。

## 1. 已处理的 7 处口径问题（决策记录）

下面 7 项已在实施中收口，保留作为决策记录；其中菜单、迁移、字段类型以实际迁移为准。

| # | 冲突点 | 现状 | 建议 |
| --- | --- | --- | --- |
| 1 | 菜单号 215–219 | 215 已是岗位管理（`SysPost`）、216 已是文件管理（`SysFile`），只剩 217/218/219 空闲 | 217 顶级目录 Agent，下挂 21701 工作台、218 配置目录（子菜单 21801–21804）、219 运行与链路，`pid=null`，order 15（概览与系统管理之间） |
| 2 | 迁移编号从 1796555800000 起 | `1796555800000-SysNotice` 已占用；现库最晚是 `1796640000000-PasswordUpdatedAt` | 按文档「接在现有迁移之后」：`1796641000000` 起，每张迁移 +1000000 |
| 3 | `sys_agent_session.user_id bigint` | 文档 DDL 写 bigint，但 `sys_user.id` 是 uuid，全库用户主键都是 uuid | 必须改 uuid，否则关联不上用户、也无法复用 data-scope |
| 4 | `sys_agent_definition.model` 填「`sys_agent_model` 的 key」 | `sys_agent_model` 只有 `provider_id` / `model_id`，没有 `key` 字段 | 给 `sys_agent_model` 加唯一 `key`（如 `standard-chat`），definition 按文档存 key |
| 5 | 表数量 | 你列了 9 张；文档第 4 章还要求 `sys_metric_definition`、`sys_agent_user_memory`、`sys_agent_eval_case`「同批迁移」 | 一并建，共 12 张。理由：没有指标目录 `query_metric` 无法工作；golden set 与跨会话记忆是第 13 章验收项 |
| 6 | AI SDK 版本 | 仓库未安装 `ai` / `@ai-sdk/vue`；当前最新 `ai@7.1.3` / `@ai-sdk/vue@4.0.193`（已实测 Node 22 下 CommonJS `require('ai')` 可用）。文档第 9 章的 `useChat({ resume: true })` 在 v7 **不存在**；`needsApproval` 在 v7 是 `ToolLoopAgent.toolApproval`；`maxSteps` 已改为 `stopWhen: stepCountIs(n)` | 用 v7 实现、保持文档意图：`resumeStream()` + `DefaultChatTransport.prepareReconnectToStreamRequest`、`resumeStreamIsReplay` 留在 transport、审批用 `toolApproval: { 工具: 'user-approval' }`、定义表的 `maxSteps` 映射成 `stopWhen` |
| 7 | 列名 `created_at` vs 现有 `create_time` | 文档 DDL 用 `created_at`；现库 20+ 张表全用 `create_time`，迁移里 `created_at` 出现 0 次 | 新表按文档用 `created_at`（表内自洽）。若你更在意全库一致，我改成 `create_time`，请一句话确认 |

另有两处文档内部小矛盾，按下面方式收口，不单独等你拍板：

- `sys_agent_definition` 同时有 `max_steps/timeout_ms/token_budget` 和 `budgets(jsonb)`：只存三列（可校验、可索引），接口层聚合成 `budgets` 对象，不存两份。
- 第 9 章 `error` chunk 写「错误码与文案」：AI SDK 的 error chunk 只带 `errorText`，错误码另用 `data-error` part 承载。

## 2. 已读的仓库约定（实现会照此执行）

- 模块：`apps/api/src/modules/<domain>/<domain>.module.ts`，实体与 service 同目录，controller 用 `@ApiTags` + `@Permissions`，列表页必须标 `@ScopedList()` / `@GlobalList()`（`scripts/check-data-scope.mjs` 会挂 CI）。
- 权限：权限码只认 `sys_menu.auth_code`，`scripts/check-permissions.mjs` 校验「接口/前端用到的码必须在种子或迁移里定义」。
- 迁移：一个特性一个文件，全部 `IF NOT EXISTS` + `ON CONFLICT DO NOTHING`，`down` 要能回滚表、菜单、角色权限；演示数据写在迁移里（参考 `1796556900000-SysPost.ts`）。
- 响应：全局 `ResponseInterceptor` 包 `{code,data,error,message}`，`@SkipWrap()` 可绕过（SSE 必须用）；异常过滤器已输出 `requestId`，traceId 复用它。
- 前端列表：`views/<域>/<模块>/list.vue` + `data.ts`，工具栏统一 `@/components/table-toolbar.vue`（文字按钮在 `#buttons`，圆形图标在 `#icons`）。
- 菜单 component 必须是 `views` 下的 .vue 路径，如 `/agent/workspace/index` → `views/agent/workspace/index.vue`。
- 契约：`packages/contracts/src/*.ts` 只放类型，`index.ts` 统一导出，改完需 `pnpm --filter @vben/contracts build`（下游读 dist）。

## 3. 文件清单

### 3.1 契约（新增 1、改 1）

```
packages/contracts/src/agent.ts        新增：UIMessage data part、artifact、DTO、run/span
packages/contracts/src/index.ts        改：export type * from './agent'
```

`agent.ts` 内容要点（类型，不含 zod）：

```ts
export type AgentArtifact =
  | { type: 'chart'; spec: AgentChartSpec }
  | {
      type: 'table';
      artifactId: string;
      columns: string[];
      rowCount: number;
      preview: Record<string, unknown>[];
    }
  | { type: 'citation'; chunkId: string; docTitle: string; offset: number }
  | { type: 'file'; name: string; url: string; size: number };

export type AgentDataParts = {
  stage: {
    stage: 'route' | 'context' | 'tool' | 'summarize' | 'degrade';
    label: string;
    toolKey?: string;
  };
  artifact: AgentArtifact;
  error: {
    code: 'NO_DATA' | 'UNAVAILABLE' | 'PERMISSION_DENIED';
    message: string;
  };
};
```

### 3.2 后端（新增约 30 个文件）

```
apps/api/src/modules/agent/
  agent.module.ts
  entities/agent-definition.entity.ts        （11 张表各一个实体）
  entities/agent-tool.entity.ts
  entities/agent-session.entity.ts
  entities/agent-message.entity.ts
  entities/agent-artifact.entity.ts
  entities/agent-run.entity.ts
  entities/agent-span.entity.ts
  entities/agent-model-provider.entity.ts
  entities/agent-model.entity.ts
  entities/metric-definition.entity.ts
  entities/agent-user-memory.entity.ts
  entities/agent-eval-case.entity.ts
  agent-definition.service.ts                定义读取（按 key 取最新 published，锁版本）
  session/agent-session.service.ts           Redis state/recent/lock + PG 读写
  session/session-key.ts                     key 约定与 TTL 常量
  context/token-estimate.ts                  中英混排 token 估算（无 tokenizer 依赖）
  context/context-builder.ts                 8k 预算分配与裁剪
  context/summarizer.service.ts              结构化摘要（覆盖式）
  runtime/agent-runtime.service.ts           tool loop、预算、fallback、降级
  runtime/model-factory.ts                   按 provider+model 造 LanguageModel，密钥解密
  runtime/tool-binder.ts                     工具白名单 → AI SDK tool（含 toolApproval）
  runtime/error-mapper.ts                    原始错误 → 两种对外语义
  runtime/numeric-provenance.ts              答案数值溯源校验
  router/agent-router.ts                     规则优先，小模型兜底
  trace/trace.service.ts                     run/span 落库、usage/成本、降级标记
  chat/chat.controller.ts                    chat / stream / stop / session / artifact
  chat/chat.service.ts                       串起 session → context → runtime → 持久化
  chat/stream-hub.ts                         活跃 run、chunk 日志、取消、续流
  dto/*.ts
  *.spec.ts                                  （见第 8 节）

apps/api/src/modules/agent-tools/
  agent-tools.module.ts
  metric/metric-catalog.service.ts           指标目录读写
  metric/metric-sql.guard.ts                 expression 白名单校验（拒绝分号/注释/子查询）
  metric/metric-scope-sql.ts                 按 scope_tag 生成 WHERE 片段 + 参数
  tool/registry.service.ts                   读 sys_agent_tool，按角色过滤可用工具
  tool/implementations/search-metrics.tool.ts
  tool/implementations/describe-metric.tool.ts
  tool/implementations/query-metric.tool.ts
  tool/implementations/render-chart.tool.ts
  tool/implementations/clarify.tool.ts
  readonly-query.service.ts                  独立 pg.Pool（只读账号、statement_timeout、LIMIT）

apps/api/src/modules/agents/statistics/
  agent.config.ts                            key/name/model/tools/budget/scope/routingKeywords
  prompt.ts                                  角色、边界、输出约束（不写路由规则）
  tools.ts                                   白名单绑定（引用 tool key，不内联实现）
  eval/statistics.golden.jsonl               50 条：问题 + 期望指标 + 期望数值
```

### 3.3 后端（修改）

```
apps/api/src/app.module.ts                  注册 AgentModule / AgentToolsModule
apps/api/src/config/env.validation.ts        新增只读库、并发、超时相关变量
apps/api/src/seed/seed-data.ts              菜单 217/218/219 与按钮、admin 授权、演示定义/工具/模型/指标
apps/api/src/redis/redis.service.ts         增量方法：setIfAbsent、rpush、lrange、ltrim、eval（不改旧方法）
apps/api/package.json                       依赖 ai、@ai-sdk/openai-compatible
```

### 3.4 前端（新增约 15、改 4）

```
apps/web-admin/src/api/agent.ts
apps/web-admin/src/views/agent/workspace/index.vue
apps/web-admin/src/views/agent/workspace/use-agent-chat.ts     useChat + transport 封装
apps/web-admin/src/views/agent/workspace/components/
  session-list.vue  message-list.vue  message-item.vue
  tool-call.vue     tool-approval.vue  stage-bar.vue
  artifact-chart.vue artifact-table.vue citation-card.vue  composer.vue
apps/web-admin/src/views/agent/definition/list.vue + data.ts
apps/web-admin/src/views/agent/tool/list.vue + data.ts
apps/web-admin/src/views/agent/metric/list.vue + data.ts + modules/form.vue
apps/web-admin/src/views/agent/model/list.vue + data.ts
apps/web-admin/src/views/agent/run/list.vue + data.ts + modules/trace-drawer.vue
apps/web-admin/src/locales/langs/{zh-CN,en-US,zh-TW}/agent.json
apps/web-admin/src/api/index.ts             export * from './agent'
apps/web-admin/package.json                 ai、@ai-sdk/vue、echarts
```

### 3.5 文档

```
docs/agent.md                架构、契约、运行手册、成本与降级口径
docs/migrations.md           迁移表追加 4 行
docs/permissions.md          权限码追加 Agent:* 清单
```

## 4. 表结构（12 张，按文档字段，含补充列）

通用：`id uuid PK default uuid_generate_v4()`；时间戳 `timestamptz`；jsonb 默认 `'{}'` / `'[]'`。

| 表 | 关键列 | 约束 / 索引 |
| --- | --- | --- |
| `sys_agent_definition` | `key`、`name`、`description`、`system_prompt`、`model`、`fallback_model`、`tool_keys jsonb`、`routing_keywords jsonb`、`knowledge_domains jsonb`、`permission_scope`、`max_steps int`、`timeout_ms int`、`token_budget int`、`version int`、`status` | `UNIQUE(key, version)`；`INDEX(status, key)`。发布态取同 key 的最大 version，会话锁 `(key, version)` |
| `sys_agent_tool` | `key`、`name`、`description`、`input_schema jsonb`、`output_schema jsonb`、`kind`(read/write/interactive)、`permission_code`、`enabled` | `UNIQUE(key)` |
| `sys_agent_session` | `user_id uuid`、`agent_key`、`agent_version int`、`title`、`state jsonb`、`summary`、`summary_until_message_id uuid`、`last_active_at` | `INDEX(user_id, last_active_at DESC)` |
| `sys_agent_message` | `session_id uuid` FK cascade、`role`、`parts jsonb`、`model`、`input_tokens`、`output_tokens` | `INDEX(session_id, created_at)` |
| `sys_agent_artifact` | `session_id`、`message_id`、`type`、`payload jsonb`、`storage_path`、`row_count`、`expires_at` | `INDEX(session_id, created_at)`、`INDEX(expires_at)`（7 天清理） |
| `sys_agent_run` | `id` 即 traceId、`session_id`、`agent_key`、`agent_version`、`status`(running/succeeded/failed/stopped)、`degraded bool`、`latency_ms`、`cost numeric(12,6)`、`error_code`、`model`、`input_tokens`、`output_tokens` | `INDEX(session_id, created_at)`、`INDEX(agent_key, created_at)`（90 天清理） |
| `sys_agent_span` | `run_id` FK cascade、`parent_id`、`type`(route/agent/llm/tool)、`name`、`started_at`、`ended_at`、`payload jsonb`（usage / 模型 / 降级原因） | `INDEX(run_id, started_at)` |
| `sys_agent_model_provider` | `code`、`name`、`base_url`、`api_key_cipher`、`timeout_ms`、`max_retries`、`enabled` | `UNIQUE(code)`；密钥复用 `modules/config/config-crypto.util` 的 AES-GCM |
| `sys_agent_model` | `key`（新增）、`provider_id` FK、`model_id`、`context_window`、`max_output`、`price_in numeric(12,4)`、`price_cached_in`（缓存命中输入价）、`price_out`、`capabilities jsonb`、`status` | `UNIQUE(key)`、`INDEX(provider_id)` |
| `sys_metric_definition` | `key`、`name`、`synonyms jsonb`、`expression`、`source_table`（新增，取数表）、`dimensions jsonb`、`time_field`、`unit`、`scope_tag`(user/log/none)、`status` | `UNIQUE(key)`；`expression` 只允许聚合表达式白名单 |
| `sys_agent_user_memory` | `user_id`、`key`、`kind`、`value jsonb`、`confidence`、`source`、`evidence_message_id`、`status`、`last_used_at`、`expires_at` | `UNIQUE(user_id, key)`；P1 只建表与读写接口，抽取任务放 P2 |
| `sys_agent_eval_case` | `agent_key`、`input`、`expected_metrics jsonb`、`expected_values jsonb`、`tags jsonb`、`enabled` | `INDEX(agent_key, enabled)` |

演示数据（每表 3–5 条）：

- 定义：`statistics` v1（draft）、v2（published），另一条 `demo-tool-agent` 仅作列表展示（不发布）。
- 工具：5 条（`search_metrics`、`describe_metric`、`query_metric`、`render_chart` 为 read，`clarify` 为 interactive）。
- 供应商 2 条（主 / 备），模型 4 条（`router-mini`、`standard-chat`、`backup-chat`、`strong-chat`）。
- 指标 5 条：新增用户数、登录次数、操作次数、失败登录数、导入任务数（全部落在现有 `sys_user` / `sys_login_log` / `sys_log` / `sys_transfer_task`，不造业务表）。
- 会话/消息/artifacts/run/span：1 个演示会话 + 3 条消息 + 2 个 artifact + 1 条 run + 6 条 span，演示用户取种子里的固定 uuid。

迁移拆分：

1. `1796641000000-AgentCoreSchema.ts`：session/message/artifact/run/span + 索引。
2. `1796642000000-AgentConfigSchema.ts`：definition/tool/provider/model/metric + 演示配置（幂等）。
3. `1796643000000-AgentMemoryEval.ts`：user_memory/eval_case + 评测用例。
4. `1796644000000-AgentMenu.ts`：菜单 217/218(+21801–21804)/219 与按钮、admin 授权。

## 5. 接口契约

统一前缀 `/api`；除流式接口外走全局响应包装。所有接口要求登录；权限码见第 7 节。

### 5.1 对话（流式）

```
POST /api/agent/chat
Headers: Authorization: Bearer <token>
Body: {
  sessionId?: string,            // 省略则新建会话
  messages: UIMessage[],         // AI SDK 原样回传，parts 内含审批结果
  trigger?: 'submit-message' | 'regenerate-message',
  messageId?: string
}
200: text/event-stream（UIMessageStream v1）
Headers: x-vercel-ai-ui-message-stream: v1, x-trace-id, x-agent-session-id
```

chunk 与前端用途：

| chunk | 关键载荷 | 说明 |
| --- | --- | --- |
| `start` | `messageId`、`messageMetadata { sessionId, traceId, agentKey, agentVersion }` | 建占位 |
| `data-stage` | `{stage,label,toolKey?}` | 「正在查询数据」等阶段提示 |
| `text-delta` | 文本增量 | 流式渲染 |
| `tool-input-available` | 工具名 + 参数 | 折叠展示调用 |
| `tool-output-available` | 摘要（不含原始行） | 折叠展示结果 |
| `data-artifact` | chart / table / citation / file | 统一渲染 |
| `data-error` | `{code,message}` | 仅两种对外语义 |
| `finish` | `finishReason`、`messageMetadata { usage, cost, degraded, traceId }` | 结束态与成本 |
| `abort` | — | 被 stop 终止 |

`error` chunk 只放可读文案（无堆栈、无 SQL、无指标内部名）。

### 5.2 续流与停止

```
GET  /api/agent/chat/:sessionId/stream    // 有活跃 run 时回放 chunk 日志并接着推；无则 204
POST /api/agent/chat/:sessionId/stop      // body { runId?: string }，返回 { runId, stopped: true }
```

- 停止不走「断连接」：`stop` 置 Redis 取消标记 + 触发进程内 AbortController，runtime 每步检查信号，run 落 `status=stopped`，span 正常收尾，已生成的部分消息保留。
- 续流：run 的 chunk 全量写 Redis 日志（`agent:run:{runId}:chunks`，TTL 10 分钟，LTRIM 2000）；客户端用 `resumeStream()` 重放。因为 AI SDK 的续流请求不带客户端游标，P1 采用「全量重放」，transport 保持默认 `resumeStreamIsReplay: true`（文档也说明只有「服务端只补剩余」时才设 false）。
- 单实例部署，活跃 run 用进程内 Map + Redis 日志；多实例扩展留 P3。

### 5.3 会话与 artifact

```
GET  /api/agent/session/list?page&pageSize&keyword      @ScopedList（只本人）
GET  /api/agent/session/:id/messages                    // parts 原样回放，供刷新后恢复
GET  /api/agent/artifact/:id?page&pageSize              // 表格类分页拉全量
```

### 5.4 配置与可观测（只读 + 发布 + 指标维护）

```
GET  /api/agent/definition/list|/:id        GET /api/agent/tool/list
POST /api/agent/definition/:id/publish      PUT  /api/agent/tool/:id        （启停/改描述）
GET  /api/agent/model/list                  PUT  /api/agent/model/:id       （改绑定/状态）
GET  /api/agent/metric/list                 POST/PUT/DELETE /api/agent/metric
GET  /api/agent/run/list                    GET  /api/agent/run/:id/spans
```

发布动作先跑该 Agent 的 golden set，不通过不允许 `status=published`（文档第 3、13 章）。P1 直接在 `publish` 内同步跑 `sys_agent_eval_case` 的指标选择回归；没有启用用例时放行并打 warning，避免新 Agent 被空集卡死。

## 6. runtime 关键设计

**一次 run 的顺序**（对应文档 6.5 的读写流程）：

1. 取签名用户 → `Agent:Workspace:Use` → 解析 `permission_scope` 得出可路由 Agent 集合。
2. 路由：新会话按 `routing_keywords` 规则命中，否则小模型分类（200 token 内，超时退回规则/唯一候选）；老会话按 `agent_key + agent_version` 取锁定定义，不再路由。
3. Redis 读 `agent:session:{sid}:state`，未命中从 PG 恢复；`SET NX` 抢 `:lock`（60s），拿不到返回「当前不可用，请稍后再试」。
4. 查询改写：老会话结合槽位/摘要/最近历史，用小模型改写成自包含问题；优先 `AGENT_ROUTER_MODEL`，不可用退回定义主模型，超时 1s 直接沿用原文；新会话无上下文，跳过。
5. 组装 brief：`question`、`facts`（槽位）、`scope`（后端注入）、`budget`（定义表下发）、`traceId`；**不传**全量历史、其他 Agent 结果、推理过程。
6. 上下文：静态层（prompt + 工具描述 + 指标目录摘要）2.5k、摘要 0.8k、最近 3 轮 1.2k、工具句柄 0.5k，输出预留 1k；超出按「先砍最老一轮 → 再压工具句柄 → 再截摘要」顺序裁剪。
7. 工具循环：`streamText` + `stopWhen(stepCountIs(maxSteps))` + `abortSignal` + `timeout`。工具执行前校验白名单与权限码；`query_metric` 走只读池。
8. fallback：主模型超时或连续 5xx → 切 `fallback_model` 重跑一次，`degraded=true`，span 记实际模型。
9. 数值溯源：抽取答案里带单位/千分位/百分号的数值，必须能在本次 run 的工具输出（含格式化前值）中找到；否则替换为降级文案并记 `error_code=NUMERIC_PROVENANCE`。
10. 结束：写回 state、追加 message（工具结果先句柄化再落库）、落 run/span、写成本；`messageCount>12` 或估算 token>6000 时异步生成摘要（覆盖式，更新 `summary_until_message_id`）。
11. 释放锁。

**降级语义**：对外只有「没查到相关数据」与「当前不可用，请稍后再试」；SQL 报错、内部指标名、堆栈只进 `sys_agent_span.payload`。部分成功时输出部分结果（「数据这边没查到，先给你…」）。

**数据权限在 SQL 层**：`query_metric` 不接受模型给的 SQL，只接受指标 key + 时间 + 维度 + 过滤；`source_table`、`expression` 来自目录表，执行时按 `scope_tag` 注入 `dept_id IN (...)` 或 `username IN (...)`，再包一层 `SELECT * FROM (...) t LIMIT :limit`，会话级 `SET LOCAL statement_timeout`，连接串用只读账号 + `default_transaction_read_only=on`。

**trace**：一次请求一个 `run`（id 即 traceId，同时回写 `x-trace-id`），树为 `run → route → agent:{key} → llm / tool:{name}`；span 记 `model`、`input_tokens`、`output_tokens`、`cost`、`degraded`。命名固定，不做 OTel 映射（第 12 章不在本期）。

## 7. 菜单与权限

| 菜单 id | 名称 | 路径 / 组件 | 权限码 |
| --- | --- | --- | --- |
| 217 | Agent（顶级目录） | `/agent` | — |
| 21701 | Agent 工作台 | `/agent/workspace` → `/agent/workspace/index` | `Agent:Workspace:Use` |
| 218 | Agent 配置（catalog） | `/agent/settings` | — |
| 21801 | Agent 定义 | `/agent/definition` → `/agent/definition/list` | `Agent:Definition:List`（按钮 `:Edit` `:Publish`） |
| 21802 | 工具注册表 | `/agent/tool` → `/agent/tool/list` | `Agent:Tool:List`（按钮 `:Edit`） |
| 21803 | 指标目录 | `/agent/metric` → `/agent/metric/list` | `Agent:Metric:List`（按钮 `:Create` `:Edit` `:Delete`） |
| 21804 | 模型配置 | `/agent/model` → `/agent/model/list` | `Agent:Model:List`（按钮 `:Edit`） |
| 219 | 运行与链路 | `/agent/run` → `/agent/run/list` | `Agent:Run:List` |

admin 默认给 `217`、`21701`、`218*`、`219` 与 List/Edit；发布与删除只给超管。

## 8. 前端设计

- `useChat` + `DefaultChatTransport({ api: '/api/agent/chat', credentials: 'include', headers: () => ({ Authorization }) , body: () => ({ sessionId }) })`；`prepareReconnectToStreamRequest` 指向 `/api/agent/chat/{chatId}/stream`。
- `onData` 收 `data-stage` → 顶部阶段条；`data-artifact` → 右侧面板追加；表格类只存 `artifactId`，展开时分页拉 `/artifact/:id`。
- 消息 parts 渲染：text / tool（折叠显参数与摘要）/ `approval-requested`（确认面板）。
- 停止：按钮同时调 `chat.stop()`（断本地流）与 `POST /stop`（真正停 run）；首版就有确认、取消、重试三个动作。
- 图表：`echarts` 按 `{markType, dimension, measures, series}` 映射成 option，模型不产出 option。
- 列表页：5 个页面全部用 `TableToolbar`，文字按钮在左、圆形图标在右；导入导出（定义/指标）用右上角圆形图标。

## 9. 分步提交（每步跑 lint / typecheck / 相关测试）

| # | 提交信息 | 内容 | 验证 |
| --- | --- | --- | --- |
| 1 | `feat(contracts): 增加 Agent 消息流与 artifact 契约` | `agent.ts` + 导出 | `pnpm --filter @vben/contracts build` |
| 2 | `feat(api): 新增 Agent 运行数据表迁移` | 迁移 1：session/message/artifact/run/span + 演示数据 | `pnpm --filter @vben/api migration:run`，`migration:revert` 回滚一次 |
| 3 | `feat(api): 新增 Agent 配置与指标目录迁移` | 迁移 2：definition/tool/provider/model/metric + 演示配置 | 同上 + `seed-data.spec` |
| 4 | `feat(api): 新增 Agent 记忆、评测表与菜单权限` | 迁移 3/4 + `seed-data.ts` + 权限 | `node scripts/check-permissions.mjs` |
| 5 | `feat(api): Agent 会话状态双写（Redis + PG）` | session service、锁、state/recent、RedisService 增量方法 | `jest agent` |
| 6 | `feat(api): Agent 上下文预算与滚动摘要` | token 估算、context builder、summarizer | 单测：8k 分配、12 轮/6k 触发 |
| 7 | `feat(api): Agent runtime 工具循环与降级` | runtime、model factory、error mapper、numeric provenance、trace | 单测 + 假 provider 跑通 3 步循环 |
| 8 | `feat(api): 指标只读工具与数据范围注入` | agent-tools 5 个工具、只读池、SQL guard | 单测：注入断言、LIMIT/超时、越权 0 行 |
| 9 | `feat(api): 统计 Agent 配置与 golden set` | `agents/statistics/*` + 50 条用例 + 离线评测脚本 | 评测脚本出报告（stub 模型可跑） |
| 10 | `feat(api): Agent 对话流式、续流与停止接口` | chat controller/service/stream hub + e2e | e2e：header、traceId、stop 生效、resume |
| 11 | `feat(web): Agent 对话工作台` | useChat、data part、artifact、审批面板 | `pnpm --filter @vben/web-admin typecheck` + 单测 |
| 12 | `feat(web): Agent 配置与运行列表页` | 5 个列表 + 语言包 | `pnpm check:permissions`、`check:data-scope` |
| 13 | `docs: 补充 Agent 接入与运维说明` | `docs/agent.md`、migrations/permissions 追加 | `pnpm run check:cspell` |

收尾统一跑：`pnpm lint && pnpm check`（含 circular/dep/permissions/data-scope/type/cspell）。

## 10. 验收对照

| 验收项 | 落地方式 | 验证 |
| --- | --- | --- |
| 指标选对率 ≥85% | 规则 + 小模型路由 + 指标同义词；50 条 JSONL + 5 条库内用例 | `statistics-routing.spec.ts` 跑 JSONL；发布时 `AgentEvaluationService` 复跑库内用例，低于 85% 返回 422 |
| 数值 100% 来自工具 | 数值溯源校验 + prompt 约束「数字只能来自工具」 | 单测：编造数字被替换为降级文案 |
| 单次上下文 6–8k | 静态 2.5k / 摘要 0.8k / 3 轮 1.2k / 句柄 0.5k，输出预留 1k | trace usage 断言 + 裁剪单测 |
| 越权用例 0 通过 | data-scope 注入 SQL；工具白名单按角色；`permission_scope` 过滤路由 | 跨部门/跨角色用例断言 0 行 + 403 |
| 失败不外泄 | `error-mapper` 只产出两种文案 | 断网/超时/SQL 报错三类单测断言无堆栈、无表名 |
| 每个请求有 traceId | run.id 复用 `x-request-id`，回写 header 与 messageMetadata | e2e 断言 header 与 run 记录一致 |

## 11. 不做（与文档一致）

- 不做知识库、`search_knowledge`、pgvector（P2）。
- 不做 Supervisor 自主规划、多 Agent 并行、Agent 互调（只允许一层 agent-as-tool，P1 只有统计一个目标）。
- 不引入 LangChain；不写 YAML 导入（第 3 章不在本期范围）。
- 不做 OTel 属性映射、MCP、A2A（第 12 章）。
- 写工具默认关闭，P1 不新增任何写工具；审批链路按通用能力实现并单测覆盖，不造演示写工具。

## 12. 风险

1. `ai@7` 是 ESM-only，Nest 编译为 CJS；本机 Node 22.23 实测 `require('ai')` 可用。Docker 用 `node:22-alpine`，若拉到 22.12 以下会启动失败，建议 CI 固定 `NODE_VERSION>=22.12`（改 Dockerfile 一行，另开提交）。
2. 真实对话需要可用的模型供应商与密钥；无密钥时用 stub provider 跑单测与评测，端到端联调需要你提供一套内部网关的 `base_url + api_key`。
3. 单实例内存态存活跃 run，重启会丢「续流」能力（消息本身已落库，可重新提问），P1 接受。
4. 数值溯源对「年份/月份」这类时间数字会误判，已用「带单位/千分位/百分号」限定范围，golden set 回归时再收紧。

---

P1 已按本计划落地；菜单为 217/218/219，迁移从 `1796641000000` 起共 12 张表，按 AI SDK v7 实现 resume 与审批。查询改写在 `context/query-rewriter.service.ts`，发布门槛在 `eval/agent-evaluation.service.ts`，两者都已接入单测。
