# Agent 后台接口

> 本文是 Agent 工作台与配置后台的接口清单，覆盖方法、路径、权限码、用途、关键参数与返回。字段不求穷尽，仅列关键字段；口径以 `apps/api/src/modules/agent/**`、`apps/api/src/modules/knowledge/knowledge.controller.ts` 的真实实现为准。系统管理接口见 [`./system.md`](./system.md)，权限码定义见 [`../permissions.md`](../permissions.md)。

## 通用约定

- **Base URL**：`/api`。除公开接口外均需 `Authorization: Bearer <accessToken>`。
- **统一响应**：普通接口返回 `{ code: 0, data, error: null, message: "ok" }`；失败 `code: -1`，HTTP 状态同步为 400/401/403/404/422。SSE 流、CSV 导出、知识库原件二进制等接口不套统一响应包装（`@SkipWrap`），直接按流式/二进制写出。
- **数据范围**：所有 Agent 控制器均挂 `DataScopeGuard`，列表与读取按当前用户部门/角色/本人范围过滤；越权访问返回 403。
- **权限码**：控制器方法上的 `@Permissions('Agent:Xxx:Yyy')` 对应菜单表 `auth_code`；`super` 角色按通配处理。同一模块区分 List / Create / Edit / Delete / Publish 时逐个校验，不合并为一个权限码。
- **分页**：`page`（默认 1）、`pageSize`（默认 20，知识库列表上限 100），分页列表返回 `{ items, total }`。

### 跨接口行为约束

- **工具试运行只放开只读工具**：`kind` 为 `read` 的工具支持试运行；`interactive`（反问类，如 `clarify`）需要等待用户交互，`write` 可能产生写操作，均不允许试运行，返回 400。试运行在干跑上下文中执行：不写 session / message / artifact，不发阶段推送，artifact 落库路径直接拦截；单步预算、10 秒超时兜底，同一用户同一工具同时只允许一次试运行（409 冲突）。
- **运行重放会真实调用模型与工具**：重放等价于替用户发起一次真实对话，会产生模型与工具调用、新的 run 与 session，并产生费用；重放接口复用开新会话的权限码 `Agent:Workspace:Use`，只读的 `Agent:Run:List` 不作为重放门槛。
- **定义版本删除约束**：
  - 单版本删除（`DELETE /agent/definition/:id`）只允许删除 `draft` 版本；已发布版本需先下线；该版本存在 `running` 会话时拦截。违反任一条件返回 422。
  - 删除全部版本（`DELETE /agent/definition/:id/versions`）要求该 key 下无已发布版本、无任何版本处于 `running` 会话；存在已发布版本或运行中会话时返回 422。
- **保存定义时的引用校验**：新增 / 更新定义时，主模型、兜底模型、工具 key 必须存在且未停用，否则返回 400 并指明缺失项；向量模型不能作为 Agent 主模型或兜底模型；单个 Agent 工具不超过 8 个；可见范围只支持 `all`、`role:xxx`、`dept:xxx`（逗号分隔）。
- **删除模型的引用拦截**：模型被任意 Agent 版本（草稿或已发布）的主模型或兜底模型引用时，删除返回 422，响应 `details.agents` 为逐版本引用明细（含 key、name、version、status、model、fallbackModel）；无引用时正常删除，供应商不随模型删除。工具、模型均提供引用反查接口（见 §6、§8.1）。
- **模型与供应商密钥**：供应商列表只回掩码字段 `apiKeyMask`（已配置为 `****已配置`，未配置为空串），不回明文；更新供应商时 `apiKey` 留空表示不修改，传值才更新密钥。
- **工具构成（当前实现）**：登记工具共 6 个 —— 5 个只读（`search_metrics`、`describe_metric`、`query_metric`、`render_chart`、`search_knowledge`）+ 1 个交互（`clarify`，interactive）。工具实现是代码资产，后台只管理元数据、启停、风险、负责人与版本，不提供任意新建/删除，避免配置出没有实现的工具。
- **CSV 导出口径**：UTF-8 BOM + CRLF（RFC4180），文件名 `agent-runs-YYYYMMDD-HHmm.csv`；列顺序见「运行记录 · 导出」小节。

## 1. 对话

控制器：`chat/chat.controller.ts`，前缀 `/api/agent`。对话与续流直接写 SSE（`@SkipWrap`），响应头携带 `x-agent-key`、`x-agent-name`、`x-agent-run-id`、`x-agent-session-id`。

| 方法 | 路径 | 权限码 | 说明 |
| --- | --- | --- | --- |
| POST | `/agent/chat` | Agent:Workspace:Use | 发起对话，返回 UIMessageStream（SSE）。请求体：`messages`（AI SDK UIMessage 数组，必填；后端只取最后一条用户消息文本）、`sessionId`（省略则新建会话）、`trigger`（`submit-message` / `regenerate-message`）、`messageId`（重新生成的消息 ID）。 |
| GET | `/agent/chat/:sessionId/stream` | Agent:Workspace:Use | 续流：先回放该 run 已产出的 chunk，再接实时流。查询参数 `runId`；响应头 `x-agent-run-id`。 |
| POST | `/agent/chat/:sessionId/stop` | Agent:Workspace:Use | 停止会话当前活跃 run。请求体 `runId`（省略则停当前会话活跃 run）；返回 `{ runId, stopped }`。由 runtime 中止模型调用，不靠断连接。 |

**配额与限流**：对话开始按 Redis 计数预检三类每日配额——单用户请求数、单用户 token 合计、单 Agent 成本（默认值与环境变量见 [`../deploy.md`](../deploy.md)）。任一维度超限返回 **429**，错误码 `AGENT_QUOTA_EXCEEDED`，响应头 `Retry-After` 为到次日零点的剩余秒数，错误体 `details: { dimension, limit, used }`（`dimension` 为 `requests` / `tokens` / `cost`）。Redis 不可用时 fail-open 放行并记 warn；token / 成本在 run 结束后按实际用量补差累加。

## 2. 会话

控制器：`chat/chat.controller.ts`，前缀 `/api/agent`。

| 方法 | 路径 | 权限码 | 说明 |
| --- | --- | --- | --- |
| GET | `/agent/session/list` | Agent:Workspace:Use | 我的会话分页列表。查询参数 `keyword`（标题关键词）、`page`、`pageSize`。返回 `{ items, total }`，条目含 `id`、`title`、`agentKey`、`agentName`、`agentVersion`、`createTime`、`lastActiveAt`。 |
| GET | `/agent/session/:id/messages` | Agent:Workspace:Use | 会话消息，刷新后回放。返回 `{ items, total }`，条目含 `id`、`role`、`parts`、`model`、`inputTokens`、`outputTokens`、`createTime`。 |

## 3. artifact 读取

控制器：`chat/chat.controller.ts`，前缀 `/api/agent`。

| 方法 | 路径 | 权限码 | 说明 |
| --- | --- | --- | --- |
| GET | `/agent/artifact/:id` | Agent:Workspace:Use | 读取 artifact 全量数据；不存在或已过期返回 404。返回 artifact 实体（含产物内容与归属信息）。 |

## 4. Agent 定义

控制器：`config.controller.ts`，前缀 `/api/agent`。定义按 key + version 存多版本；只有 `published` 参与路由，同 key 取最大 version 生效。

### 4.1 路由清单

| 方法 | 路径 | 权限码 | 说明 |
| --- | --- | --- | --- |
| GET | `/agent/definition/list` | Agent:Definition:List | 定义列表（含草稿与已发布各版本），按返回字段回填展示。条目含 `id`、`key`、`name`、`description`、`model`、`fallbackModel`、`systemPrompt`、`routingKeywords`、`tools`（toolKeys）、`permissionScope`、`maxSteps`、`timeoutMs`、`tokenBudget`、`status`、`version`、`createTime`、`updateTime`。 |
| POST | `/agent/definition` | Agent:Definition:Edit | 新增定义（生成首个 draft 版本）。必填 `key`（小写字母/数字/下划线/连字符，`^[a-z][a-z0-9_-]{1,63}$`）、`name`、`description`、`model`、`systemPrompt`；可选 `fallbackModel`、`permissionScope`、`routingKeywords`、`tools`、`maxSteps`（1–10）、`timeoutMs`（1000–120000）、`tokenBudget`（2000–16000）。 |
| PUT | `/agent/definition/:id` | Agent:Definition:Edit | 更新指定版本草稿。可改 `name`、`description`、`model`、`fallbackModel`、`systemPrompt`、`routingKeywords`、`tools`、`permissionScope`、`maxSteps`、`timeoutMs`、`tokenBudget`；未传字段不更新。 |
| POST | `/agent/definition/:id/publish` | Agent:Definition:Publish | 发布指定版本；同 key 的其他已发布版本降回 draft。发布前跑评测门槛：有启用用例时通过率低于 85% 返回 422；无可执行用例则跳过门槛。 |
| POST | `/agent/definition/:id/unpublish` | Agent:Definition:Edit | 下线指定版本：同 key 已发布版本转回草稿；本身已是草稿时幂等返回。下线不走发布门槛、不触发评测。 |
| DELETE | `/agent/definition/:id` | Agent:Definition:Edit | 删除单个版本（仅 draft，详见「跨接口行为约束」）。成功返回 `{ id }`。 |
| DELETE | `/agent/definition/:id/versions` | Agent:Definition:Edit | 删除同一 key 的全部版本（入参为该 key 下任一版本主键）；存在已发布版本或运行中会话时 422。成功返回 `{ key, deleted }`（`deleted` 为删除版本数）。 |

### 4.2 复制

后端**没有**独立的复制路由。前端「复制」动作复用新增接口：把源版本字段回填到 `POST /agent/definition` 表单后提交，由后端生成新 key 的 draft 版本。

## 5. 评测用例

控制器：`eval.controller.ts`，前缀 `/api/agent`。用例按 Agent key 维护 golden set；权限沿用定义页：列表与立即评测用 `Agent:Definition:List`，增删改用 `Agent:Definition:Edit`。

| 方法 | 路径 | 权限码 | 说明 |
| --- | --- | --- | --- |
| GET | `/agent/eval/case/list` | Agent:Definition:List | 用例列表，查询参数 `agentKey`（必填，精确匹配）。返回 `{ items, total }`，条目含 `id`、`agentKey`、`input`、`expected`（期望命中的指标 key）、`tags`、`enabled`、`createTime`。 |
| POST | `/agent/eval/case` | Agent:Definition:Edit | 新增用例。必填 `agentKey`、`input`、`expected`（指标 key 数组）；可选 `tags`、`enabled`（默认 true）。 |
| PUT | `/agent/eval/case/:id` | Agent:Definition:Edit | 更新用例；不允许改动所属 `agentKey`。可改 `input`、`expected`、`tags`、`enabled`。 |
| DELETE | `/agent/eval/case/:id` | Agent:Definition:Edit | 删除用例。 |
| POST | `/agent/eval/run` | Agent:Definition:List | 立即评测：按请求体 `definitionId`（必填，UUID）定位定义，跑一次现有评测流程；不修改定义状态、不触碰发布门槛。定义不存在返回 404。返回评测报告 `{ applicable, accuracy, passed, total, failures }`（`failures` 为未通过用例明细，最多 20 条；条目含 `input`、`passed`、`picked`、`expected`）。 |

## 6. 工具

控制器：`config.controller.ts`（列表、更新）与 `tool.controller.ts`（引用反查、试运行），前缀 `/api/agent`。

| 方法 | 路径 | 权限码 | 说明 |
| --- | --- | --- | --- |
| GET | `/agent/tool/list` | Agent:Tool:List | 工具列表。条目含 `id`、`key`、`name`、`description`、`kind`（`read` / `write` / `interactive`）、`permissionCode`、`enabled`、`inputSchema`、`outputSchema`、`version`、`owner`、`riskLevel`、`deprecated`、`updatedAt`、`updatedByName`、`revisionCount`、`referenceCount`（引用该工具的 Agent 版本数）、`publishedReferenceCount`（其中已发布版本数，用于停用影响面判断）。 |
| GET | `/agent/tool/usage` | Agent:Tool:List | 工具运行概况（只读聚合 `sys_agent_span` 中 `type='tool'` 的节点）。查询参数 `days`（默认 7，限定 1–30）。返回 `{ windowDays, items }`，条目含 `key`、`calls`、`succeeded`、`failed`、`p95Ms`（窗口内无完结调用为 `null`）、`lastCalledAt`，按调用次数倒序。不额外埋点，停用或改说明不影响历史统计。 |
| PUT | `/agent/tool/:id` | Agent:Tool:Edit | 更新工具登记信息。可改 `description`、`enabled`、`owner`、`riskLevel`、`deprecated`、`changeNote`；工具实现留在代码侧，登记表只存元信息与权限码，不提供后台任意新建/删除。每次实际变化生成新版本并写不可变快照。停用仍被已发布 Agent 引用的工具时返回 409 并给出引用数；确认停用需带 `force: true`。 |
| GET | `/agent/tool/:id/references` | Agent:Tool:List | 引用反查：哪些 Agent 版本（draft + published）引用了该工具。返回 `{ items }`。 |
| GET | `/agent/tool/:id/revisions` | Agent:Tool:List | 工具配置版本列表，按版本倒序。条目含 `version`、`action`（`seed` / `update` / `rollback`）、`changeNote`、`sourceVersion`、`operatorName`、`createdAt`。 |
| POST | `/agent/tool/:id/rollback` | Agent:Tool:Edit | 回滚到指定版本。请求体 `version`、可选 `changeNote` / `force`；回滚生成新版本而非改写历史，若目标版本为停用且仍有已发布引用，需 `force: true`。 |  |
| POST | `/agent/tool/:id/trial` | Agent:Tool:List | 工具试运行（仅只读工具，干跑上下文）。请求体 `input`（工具入参 JSON 对象）。返回 `{ executed, durationMs, error, result? }`；非只读工具返回 400，并发冲突返回 409，超时（10 秒）返回稳定失败文案。 |

## 7. 运行记录

控制器：`trace.controller.ts`，前缀 `/api/agent`。`run` 是 trace 的根，主键即 traceId；`spans` 返回树，前端按 run → agent → llm / tool 展示耗时与用量。

### 7.1 路由清单

| 方法 | 路径 | 权限码 | 说明 |
| --- | --- | --- | --- |
| GET | `/agent/run/list` | Agent:Run:List | 我的运行记录分页列表。筛选条件见下方「筛选条件」；返回 `{ items, total }`，条目含 `id`、`sessionId`、`agentKey`、`agentVersion`、`status`、`degraded`、`latencyMs`、`cost`、`model`、`inputTokens`、`outputTokens`、`errorCode`、`failedSpanCount`、`createTime`。 |
| GET | `/agent/run/summary` | Agent:Run:List | 运行记录汇总，与列表同一组筛选条件（汇总口径 = 列表口径）。返回 `{ total, succeeded, failed, stopped, running, successRate, avgLatencyMs, totalCost, inputTokens, outputTokens }`。 |
| GET | `/agent/run/export` | Agent:Run:List | 按当前筛选条件全量导出 CSV（不分页，`@SkipWrap`）。响应 `Content-Type: text/csv; charset=utf-8`，`Content-Disposition` 文件名 `agent-runs-YYYYMMDD-HHmm.csv`。 |
| GET | `/agent/run/:id/spans` | Agent:Run:List | 链路树。返回 span 节点数组（树形），节点含 `id`、`parentId`、`type`、`name`（`route` / `agent:key` / `llm` / `tool:name`）、`startedAt`、`endedAt`、`payload`、`status`、`children`。 |
| POST | `/agent/run/:id/replay` | Agent:Workspace:Use | 重放历史运行记录。**会真实调用模型与工具，产生新 run/session 与费用**（见「跨接口行为约束」）。原记录不存在、不属于本人、原 Agent 版本已删除或无访问权限时分别返回 404 / 422 / 403。返回 `{ runId, sessionId, agentKey, agentVersion, replayOfRunId }`；运行在后台继续，异常只记日志不外抛。 |

### 7.2 筛选条件（列表 / 汇总 / 导出共用）

- `agentKey`：按 Agent key 精确筛选。
- `status`：`succeeded` / `failed` / `stopped` / `running`。
- `startTime`、`endTime`：ISO 字符串，按 `createdAt` 闭区间过滤，空值不限制。
- `failedSpanOnly`：布尔，只看含失败 span 的运行记录（默认 false）。
- `page`、`pageSize`：仅列表使用。

### 7.3 CSV 列顺序

导出列固定为（前后端约定，不调整顺序）：

`runId`、`sessionId`、`agentKey`、`version`、`status`、`startedAt`、`finishedAt`、`latencyMs`、`inputTokens`、`outputTokens`、`cost`、`errorCode`

- 编码：UTF-8 BOM；行分隔符 CRLF（RFC4180）；含逗号、双引号、换行的字段按规则转义。
- `finishedAt` 优先取真实结束时间（ISO），为空时回退 `createdAt + latencyMs` 推导；两者都没有留空。
- `cost` 固定保留 6 位小数；`latencyMs` 为空时留空。

### 7.4 运行反馈

控制器：`feedback.controller.ts`，前缀 `/api/agent/feedback`。反馈以 `runId` 为唯一键，一条运行最多一条反馈；保存提交时的问答快照，后续消息变化不影响复盘。

| 方法 | 路径 | 权限码 | 说明 |
| --- | --- | --- | --- |
| POST | `/agent/feedback` | Agent:Workspace:Use | 提交或更新本人对一条 run 的反馈。请求体 `runId`、`rating`（`up` / `down`）、可选 `reasonCode`（`wrong_answer` / `wrong_tool` / `missing_data` / `bad_citation` / `too_slow` / `other`）、`comment`（最多 2000 字）。重复提交覆盖原评分并把状态重置为 `open`；不能评价他人的 run。 |
| GET | `/agent/feedback/list` | Agent:Run:List | 反馈分页列表，按当前用户数据范围过滤（全部 / 部门 / 仅本人）。筛选参数：`agentKey`、`rating`、`status`（`open` / `resolved` / `dismissed`）、`startTime`、`endTime`、`page`、`pageSize`。返回 `{ items, total }`，条目含问答快照、评分、原因、备注、状态与处理人。 |
| GET | `/agent/feedback/summary` | Agent:Run:List | 与列表同一组筛选条件的汇总：`{ total, up, down, upRate, open, byReason }`；`open` 指待处理负反馈，`upRate` 无反馈时为空。 |
| POST | `/agent/feedback/:id/status` | Agent:Run:List | 更新处理状态：`resolved` / `dismissed` / `open`。操作人必须能访问提交人所在数据范围；重新打开会清空处理人。 |

反馈不写入审计表：它是用户对运行结果的评价，不是配置变更；运营处理状态通过本表 `handledBy` / `handledAt` 留痕。

## 8. 模型与供应商

控制器：`config.controller.ts`（CRUD 与引用明细）、`model-test.controller.ts`（连通性测试），前缀 `/api/agent`。

### 8.1 模型

| 方法 | 路径 | 权限码 | 说明 |
| --- | --- | --- | --- |
| GET | `/agent/model/list` | Agent:Model:List | 模型列表。条目含 `id`、`key`、`providerId`、`providerCode`、`modelId`、`contextWindow`、`maxOutput`、`capabilities`、`priceIn`、`priceOut`、`priceCachedIn`、`status`。 |
| POST | `/agent/model` | Agent:Model:Create | 新增模型。必填 `providerId`、`modelId`；可选 `key`（留空按模型名生成）、`contextWindow`（≥1024）、`maxOutput`（≥64）、`capabilities`、`priceIn`、`priceOut`、`priceCachedIn`、`status`。成功返回 `{ id }`。 |
| PUT | `/agent/model/:id` | Agent:Model:Edit | 更新模型。可改 `providerId`、`modelId`、`contextWindow`、`maxOutput`、`capabilities`、`priceIn`、`priceOut`、`priceCachedIn`、`status`；`providerId` 指向不存在的供应商返回 400，模型不存在返回 404。成功返回 `{ id }`。 |
| DELETE | `/agent/model/:id` | Agent:Model:Delete | 删除模型。被任意 Agent 版本主模型或兜底模型引用时返回 422，`details.agents` 为逐版本引用明细（`id`、`key`、`name`、`version`、`status`、`model`、`fallbackModel`）；无引用时物理删除，供应商不级联删除。成功返回 `{ id }`。 |
| GET | `/agent/model/:id/references` | Agent:Model:List | 模型被引用的逐版本明细（与删除拦截共用同一查询）；模型不存在返回 404，无引用返回空数组。条目结构同 422 明细。 |
| POST | `/agent/model/:id/test` | Agent:Model:Edit | 模型连通性测试：探测该模型所属供应商，只读探测，不读写业务数据。返回 `{ ok, latencyMs, modelCount, mode, error }`；`mode` 为 `models`（走 `/models` 列表）或 `chat`（降级的最小对话探测）。 |

### 8.2 供应商

| 方法 | 路径 | 权限码 | 说明 |
| --- | --- | --- | --- |
| GET | `/agent/model/provider/list` | Agent:Model:List | 供应商列表。条目含 `id`、`code`、`name`、`baseUrl`、`apiKeyMask`、`timeoutMs`、`maxRetries`、`enabled`。密钥只回掩码，不明文返回。 |
| POST | `/agent/model/provider` | Agent:Model:Create | 新增供应商。必填 `code`、`name`、`baseUrl`；可选 `apiKey`（明文仅提交时出现，落库前加密）、`enabled`、`maxRetries`（≥0）、`timeoutMs`（≥1000）。成功返回 `{ id }`。 |
| PUT | `/agent/model/provider/:id` | Agent:Model:Edit | 更新供应商。可改 `name`、`baseUrl`、`enabled`、`maxRetries`、`timeoutMs`、`apiKey`；`apiKey` 留空表示不修改，传值才更新密钥。成功返回 `{ id }`。 |

## 9. 指标

控制器：`config.controller.ts`，前缀 `/api/agent`。指标定义由只读连接池试算，SQL 由指标定义编译，接口不接收用户 SQL。

前端「Agent 配置 → 数据接入」分三个页签：指标口径负责新增/编辑/试算，数据表只读展示已登记表与字段，调用看板展示审计聚合。新增指标走三步向导：业务定义 → 数据口径 → 保存草稿并试算 → 启用并生成评测；技术字段收在详情抽屉，不铺在主列表。详情抽屉可对已有指标补生成评测用例，并查看版本历史、回滚到任一历史版本；生成评测后该指标受删除保护。

指标口径有两种形态：结构化口径（`aggregation` + `measure` + `filters`，表达式由服务端编译）和历史自定义表达式（`aggregation=custom`，直接使用 `expression`）。过滤值以参数占位执行，不拼进 SQL 文本；`expression` 在结构化口径下是编译结果缓存，仅用于展示与检索。

| 方法 | 路径 | 权限码 | 说明 |
| --- | --- | --- | --- |
| GET | `/agent/metric/list` | Agent:Metric:List | 指标列表，按 key 升序。条目含 `key`、`name`、`synonyms`、`aggregation`、`measure`、`expression`、`filters`、`sourceTable`、`dimensions`、`timeField`、`unit`、`status`、`version`、`updatedAt`、`evalCaseCount`。数据范围不随条目返回：由 `sourceTable` 在代码里登记的策略决定。 |
| GET | `/agent/metric/tables` | Agent:Metric:List | 已登记取数表：返回 `table`、`label`、`scope`、`minCellSize`、`dimensions`、`columns`、`metricCount`、`enabledMetricCount`。只读，只暴露 `metric/metric-scope-policy.ts` 白名单表；`columns` 已过滤密码、手机号、邮箱、Token 等敏感字段；新表仍需代码评审。 |
| GET | `/agent/metric/usage` | Agent:Metric:List | 指标近 7 天对话取数次数：返回 `{ since, items: [{ key, count }] }`，按次数倒序。取数来自审计 `agent.metric.query`，不返回用户明细。 |
| GET | `/agent/metric/usage/dashboard` | Agent:Metric:List | 调用看板：`days` 只接受 7 / 14 / 30，其它值回退 7。返回 `{ totalQueries, activeMetrics, enabledMetrics, zeroUsageMetrics, daily, top, zeroUsage }`。`daily` 按 Asia/Shanghai 补齐零值日期；`top` 最多 5 条；`zeroUsage` 最多 20 条启用但零调用的指标。只做审计聚合，不返回用户明细。 |
| POST | `/agent/metric` | Agent:Metric:Create | 新增指标。必填 `key`、`name`、`sourceTable`、`timeField`；结构化口径传 `aggregation`（`count` / `count_distinct` / `sum` / `avg` / `min` / `max`）与 `measure`（`count` 可为 `*`），可选 `filters`；自定义口径传 `aggregation=custom` 与 `expression`。`sourceTable` 必须已登记数据范围策略。 |
| PUT | `/agent/metric/:id` | Agent:Metric:Edit | 按 id 局部更新，未传字段沿用旧值；`status` 可单独传用于启停。`key` 创建后不可修改，传不同值返回 400；不接受 `scopeTag` 一类范围配置。结构化口径的 `expression` 由服务端覆盖，传入值会被忽略。 |
| DELETE | `/agent/metric/:id` | Agent:Metric:Delete | 删除指标。成功返回 `{ id }`。被评测用例引用时返回 409，必须先停用指标或调整用例，避免评测集出现悬空指标。删除时级联删除版本快照。 |
| GET | `/agent/metric/:id/revisions` | Agent:Metric:List | 指标版本历史，按版本倒序。返回 `version`、`action`（create / update / import / rollback / seed）、`changeNote`、`changedFields`（相对上一版）、`diffFromCurrent`（相对当前口径，回滚前提示用）、`sourceVersion`、`operatorName`、`createdAt`。 |
| POST | `/agent/metric/:id/rollback` | Agent:Metric:Edit | 回滚到指定版本。请求体 `{ version, changeNote? }`；复制历史快照生成新版本，不覆盖历史，也不接受前端直接提交口径。目标版本的 `status` 会一并恢复。 |
| GET | `/agent/metric/export/yaml` | Agent:Metric:List | 导出全部指标 YAML，返回 `{ filename, content, count }`。文件不含范围策略，`expression` 仅作展示；导入时会按结构化口径重新编译。 |
| POST | `/agent/metric/import` | Agent:Metric:Edit | 导入 YAML。请求体 `{ content, dryRun?, overwrite? }`；`dryRun` 默认 true，只有显式传 false 才写入；同名指标需 `overwrite=true`。导入前逐条走白名单、表/列存在性与敏感字段校验，全部通过后单事务写入，任一条失败整体回滚。 |
| POST | `/agent/metric/:id/eval-cases` | Agent:Definition:Edit | 按指标生成评测用例。请求体 `agentKey`；生成总量、分组、趋势三条，已存在同输入且期望该指标时跳过。返回 `{ created, skipped, items }`。 |
| POST | `/agent/metric/:id/test` | Agent:Metric:Edit | 指标试算：上线前用只读池跑一次。请求体 `from`、`to`（`YYYY-MM-DD`）、可选 `dimension`（须属于该指标 dimensions）、`grain`（`day` / `week` / `month`）、`comparison`（`previous_period` / `previous_year`）、`timezone`（IANA 时区，非法或缺省回退 Asia/Shanghai）。`grain` 与 `dimension` 互斥；`comparison` 只支持不分组的总量。返回 `{ columns, rows, rowCount, grain?, comparison?, suppressedCount, note? }`：分组最多 20 行、时间序列最多 90 行，分组主体数少于 5 人的行已隐藏，`suppressedCount` 为隐藏分组数（含互补抑制），`comparison` 的对比窗口同样走抑制。 |

## 10. 知识库

控制器：`knowledge.controller.ts`，前缀 `/api/agent/knowledge`。文档经上传落 `pending` 后异步摄取（切片、向量化）；读取与检索按数据范围 ACL 过滤。

| 方法 | 路径 | 权限码 | 说明 |
| --- | --- | --- | --- |
| POST | `/agent/knowledge/upload` | Agent:Knowledge:Upload | 上传文档，`multipart/form-data`，字段 `file`（Markdown / TXT / PDF / DOCX，≤25MB，内存存储）；表单字段 `title`（留空取文件名）、`aclScope`（`all` / `role:xxx` / `dept:xxx`，多个逗号分隔；留空按上传人部门生成）。 |
| GET | `/agent/knowledge/list` | Agent:Knowledge:List | 可见文档分页列表。查询参数 `keyword`（标题模糊）、`status`（`pending` / `parsing` / `ready` / `failed`）、`page`、`pageSize`（上限 100）。返回 `{ items, total }`，条目含 `id`、`title`、`sourceType`、`status`、`aclScope`、`ownerDeptId`、`version`、`fileId`、`fileUrl`、`chunkCount`、`lastError`、`createdAt`、`updatedAt`。 |
| GET | `/agent/knowledge/:id` | Agent:Knowledge:List | 文档详情。返回 `id`、`title`、`status`、`version`、`aclScope`、`ownerDeptId`、`fileId`、`fileUrl`、`createdAt`、`updatedAt`；不可见或不存在返回 404。 |
| GET | `/agent/knowledge/:id/chunks` | Agent:Knowledge:List | 文档切片列表，用于页内预览原文。条目含 `chunkId`、`seq`、`headingPath`、`content`、`tokenCount`、`pageFrom`、`pageTo`，按 `seq` 升序。 |
| GET | `/agent/knowledge/:id/source` | Agent:Knowledge:List | 文档原件信息：`fileName`、`kind`、`mime`、`size`、`version`、`text`。Markdown/TXT 直接带原文；DOCX 带解析后纯文本；PDF 不在 JSON 里塞文本，由原件内容接口流式返回。 |
| GET | `/agent/knowledge/:id/source/raw` | Agent:Knowledge:List | 文档原件字节，供前端 blob 内嵌预览或下载（`@SkipWrap`，二进制直出）。响应 `Content-Type` 按文件 MIME，`Content-Disposition: inline`；原件丢失返回 404。 |
| POST | `/agent/knowledge/:id/reindex` | Agent:Knowledge:Reindex | 重建文档切片与向量（重新入队摄取任务）。返回 `{ queued: true }`；文档正在处理中返回 400。 |
| DELETE | `/agent/knowledge/:id` | Agent:Knowledge:Delete | 软删文档并释放文件引用；不可见或不存在返回 404。 |
| POST | `/agent/knowledge/search` | Agent:Knowledge:Search | 检索测试：用真实检索服务跑一条问题，验收召回效果。请求体 `query`（必填，1–200 字符）、`topK`（3–5，默认 4）。返回 `{ items, total }`；命中条目含 `documentId`、`chunkId`、`headingPath`、`content`、`score` 等。 |

## 11. 变更记录（审计）

控制器：`audit.controller.ts`，前缀 `/api/agent`。只读审计列表，记录 Agent 配置与运维操作的 before/after 字段级 diff；不复制对话正文与 prompt 原文，密钥类字段掩码。

| 方法 | 路径 | 权限码 | 说明 |
| --- | --- | --- | --- |
| GET | `/agent/audit/list` | Agent:Audit:List | 变更记录分页列表，按操作时间倒序。查询参数：`resourceType`（定义 / 用例 / 工具 / 模型 / 供应商 / 指标 / 知识文档）、`resourceKey`（业务标识模糊）、`action`（动作精确）、`actorId`（操作人）、`startTime` / `endTime`（ISO 闭区间）、`page`、`pageSize`。返回 `{ items, total }`，条目含 `id`、`actorId`、`actorName`、`action`、`resourceType`、`resourceId`、`resourceKey`、`before`、`after`、`ip`、`requestId`、`createdAt`。 |

审计写入为 best-effort：落库失败只记 warn，不阻断业务；只读接口（列表、详情、引用反查、检索测试）不落审计行。
