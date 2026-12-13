# Agent 操作审计与配额设计

> **落地状态（2026-12-11）**：阶段 1（Agent 操作审计）与阶段 3（配额与限流）**已实现**，下文字段、键、权限码、默认值均与代码对齐；阶段 2 权限矩阵见 [`agent-permission-matrix.md`](./agent-permission-matrix.md)，阶段 4 引用一致性与巡检见 [`agent-admin-operations.md`](./agent-admin-operations.md) §六。
> 基线复核日期：2026-12-11；代码口径以 `apps/api/src/modules/agent/**`、`apps/api/src/modules/agent-tools/**`、`apps/api/src/modules/knowledge/**` 为准。

## 1. 基线复核结论（阶段 0 历史快照）

> 以下为阶段 0 复核时的基线记录，仅作历史对照；当前实现以 §2–§7 与代码为准。

复核时的真实状态（本地仓库 `/Users/y2001/code/agent/vben`）：

| 项 | 结论 |
| --- | --- |
| 当前分支 | `main`，与 `origin/main` 一致 |
| HEAD | `0bf7049`（docs: 补知识库权限与浏览器 E2E 文件数） |
| 工作区 | 干净；仅未跟踪 `docs/reports/agent-workspace-redesign/`（不提交） |
| 后端测试 | `pnpm -F @vben/api test`：**64 suites / 463 tests 全绿**（真实运行，6.1s） |
| 最新迁移号 | `1796652000000-AgentRunTiming`（新增迁移从 `1796653000000` 起编，不改历史迁移） |
| 既有审计缺口 | 全局日志拦截器只覆盖 `/system/*`、`/user/profile`、`/auth/password`，`/api/agent/*` 配置变更与越权操作**未落 `sys_log`**（见 `docs/agent.md` §11、`docs/agent-admin-operations.md` §五） |

## 2. 审计表 `sys_agent_audit_log`（阶段 1 已实现）

### 2.1 字段

| 列名 | 类型 | 说明 |
| --- | --- | --- |
| `id` | uuid，主键 | 审计行主键 |
| `actor_id` | varchar(64)，可空 | 操作人用户 ID；系统触发或匿名时为空 |
| `actor_name` | varchar(64)，可空 | 操作人昵称 / 用户名冗余快照，避免用户改名后历史不可读 |
| `action` | varchar(64) | 动作枚举，命名 `agent.<resource>.<verb>`（见 §3.1） |
| `resource_type` | varchar(32) | 资源类型：`definition` / `eval_case` / `tool` / `model` / `provider` / `metric` / `knowledge` |
| `resource_id` | varchar(64)，可空 | 资源主键（版本 ID、用例 ID、模型 ID 等） |
| `resource_key` | varchar(64)，可空 | 业务稳定标识：Agent key、模型 key、指标 key、知识文档 key/文件名等，便于按业务对象串起全部变更 |
| `before` | jsonb，默认 `'{}'` | 变更前快照的**字段级 diff**；无变化为 `{}`，删除动作存被删前的字段 |
| `after` | jsonb，默认 `'{}'` | 变更后快照的**字段级 diff**；新增动作存新增字段，删除动作为 `{}` |
| `ip` | varchar(64)，可空 | 请求来源 IP，取 `request.ip ?? request.socket.remoteAddress`（与 `log.interceptor` 同一口径） |
| `request_id` | varchar(64)，可空 | 请求追踪 ID，取请求头 `x-request-id`（与全局异常过滤器同一口径），便于审计行与日志/run 串联 |
| `created_at` | timestamptz | 操作时间，列表按其倒序 |

### 2.2 索引

- `IDX_agent_audit_created_at (created_at DESC)`：默认时间倒序列表。
- `IDX_agent_audit_resource (resource_type, resource_key)`：按业务对象查全部变更。
- `IDX_agent_audit_actor (actor_id)`：按操作人追溯。

### 2.3 为什么不复用 `sys_log`

1. **粒度不同**：`sys_log` 是 HTTP 级操作日志（方法、路径、参数、HTTP 状态、耗时），审计需要资源对象级的 before/after 字段 diff 与稳定 `resource_key`，两套结构不兼容。
2. **正文不重复落库**：聊天消息正文、工具结果已在 `sys_agent_message` / `sys_agent_run` / `sys_agent_span`；审计表只记**配置与运维操作**，不复制对话正文，也不存 prompt 全文。
3. **敏感口径不同**：`sys_log` 的脱敏只覆盖密码/令牌；审计需要对 prompt 摘要化、密钥掩码，规则独立成一套。
4. **查询口径不同**：审计按资源类型、资源 key、操作人、时间范围过滤；`sys_log` 按模块、动作、用户过滤。

## 3. 记录范围

### 3.1 记录的动作清单

| resourceType | action | 埋点服务 / 触发动作 |
| --- | --- | --- |
| `definition` | `agent.definition.create` | 新建草稿定义 |
| `definition` | `agent.definition.update` | 更新定义（已发布版本派生新草稿） |
| `definition` | `agent.definition.publish` | 发布版本（过发布门槛后） |
| `definition` | `agent.definition.unpublish` | 下线版本 |
| `definition` | `agent.definition.delete_version` | 删除单版本 |
| `definition` | `agent.definition.delete_all_versions` | 删除同 key 全部版本 |
| `eval_case` | `agent.eval_case.create` | 新增评测用例 |
| `eval_case` | `agent.eval_case.update` | 更新评测用例 |
| `eval_case` | `agent.eval_case.delete` | 删除评测用例 |
| `tool` | `agent.tool.update` | 启停 / 调整工具说明 |
| `model` | `agent.model.create` | 新增模型 |
| `model` | `agent.model.update` | 更新模型参数 |
| `model` | `agent.model.delete` | 删除模型 |
| `model` | `agent.model.test` | 模型连通性测试 |
| `provider` | `agent.provider.create` | 新增供应商 |
| `provider` | `agent.provider.update` | 更新供应商（含换密钥） |
| `metric` | `agent.metric.create` | 新增指标 |
| `metric` | `agent.metric.update` | 更新指标 |
| `metric` | `agent.metric.delete` | 删除指标 |
| `metric` | `agent.metric.test` | 指标试算 |
| `knowledge` | `agent.knowledge.upload` | 上传文档 |
| `knowledge` | `agent.knowledge.reindex` | 重建索引 |
| `knowledge` | `agent.knowledge.delete` | 删除文档 |

动作常量集中在审计服务内导出枚举，控制器 / 服务引用同一套字符串，避免散落字面量漂移。

### 3.2 明确不记录的内容

- **聊天消息正文**：用户提问、助手回复、工具入参与结果——已落 `sys_agent_message` / run / span，审计不复制。
- **Prompt 全文**：`systemPrompt` / `prompt` 不在审计表存原文，只存「长度 + sha256 摘要」（见 §3.3）。
- **任何 API key / 密文**：`apiKey`、`apiKeyCipher`、`api_key`、`api_key_cipher` 永不入库；after 中统一写 `"****"` 或直接剔除，before 快照同样不携带密文。
- **瞬时探测结果**：模型测试、指标试算只记录「执行了测试」这一动作与资源标识，不回存供应商模型清单 / 试算结果明细。
- **未改变配置的读取操作**：列表、详情、引用反查、检索测试等只读接口不落审计行。

### 3.3 快照脱敏与 diff 规则

审计服务 `record()` 内部统一处理，调用方只传变更前 / 后的原始快照：

1. **字段级 diff**：before/after 按字段比对，只保留发生变化的字段；`before` 存旧值、`after` 存新值；无任何变化时两侧都记 `{}`，仍落一行审计（动作可追溯）。
2. **prompt 类字段**：键名为 `systemPrompt` / `prompt` 时，值替换为 `{ length: <字符数>, digest: <sha256 前 16 位> }`，不存原文。
3. **密钥类字段**：键名命中 `apiKey` / `apiKeyCipher` / `api_key` / `api_key_cipher` 时，值统一替换为 `"****"`；序列化后不允许出现明文密钥或密文。
4. **递归处理**：对象 / 数组逐层脱敏，数组截断到合理长度（沿用 `log.interceptor` 的深度与条数上限思路），避免审计表被大字段撑爆。

## 4. 权限码与菜单规划

| 项 | 规划 |
| --- | --- |
| 权限码 | `Agent:Audit:List` |
| 菜单 ID | `21806`（避开已占用的 `21805` 知识库；挂在 Agent 配置目录 `218` 下） |
| 路由路径 | `/agent/audit` |
| 前端组件 | `/agent/audit/list`（对应 `views/agent/audit/list.vue`） |
| 可见角色 | `super` 通配；`admin` 默认追加该菜单 ID（审计 / 运维只读角色）；普通 `user` / `guest` 不可见 |
| 接口 | `GET /agent/audit/list`，`@Permissions('Agent:Audit:List')`，`@GlobalList()` |
| 迁移 | 新文件 `1796654000000-AgentAuditMenu.ts`，参考 `1796649000000-KnowledgeMenu.ts` 的菜单插入与角色授权写法 |

审计页是只读列表，不新增编辑 / 删除按钮权限码。

## 5. 配额与限流（阶段 3 已实现）

### 5.1 配额维度

| 维度 | 计数对象 | 计量 | 环境变量（默认，`0`/负数不限） |
| --- | --- | --- | --- |
| 用户请求数 | `user_id + 自然日` | 当日对话请求次数 | `AGENT_DAILY_REQUESTS_PER_USER`（默认 `200`） |
| 用户 token | `user_id + 自然日` | 当日输入 + 输出 token 合计 | `AGENT_DAILY_TOKENS_PER_USER`（默认 `200000`） |
| Agent 成本 | `agent_key + 自然日` | 当日折算成本，口径复用 run 成本公式 | `AGENT_DAILY_COST_PER_AGENT`（默认 `5`） |

### 5.2 键、TTL 与计数时机

- Redis 键：`agent:quota:req:{userId}:{yyyy-MM-dd}`、`agent:quota:tokens:{userId}:{yyyy-MM-dd}`、`agent:quota:cost:{agentKey}:{yyyy-MM-dd}`；日期为服务器本地自然日。
- TTL：到次日零点后再保留 2 小时，跨天自然重置，无需手动清理。
- **请求数**：对话开始时原子预占 1 次（Lua `INCRBY` 后比较，超限回滚本次自增，不使用先读后写）；进入模型调用前失败则释放预占。
- **token / 成本**：进入对话前只读预检当前用量；run 正常结束后按实际 `inputTokens + outputTokens` 与 `cost` 补差累加，不重复计数。

### 5.3 超限响应

- 状态码 **429**，稳定错误码 `AGENT_QUOTA_EXCEEDED`；响应头 `Retry-After` 为到次日零点的剩余秒数。
- 错误体 `details`：`{ dimension: 'requests' | 'tokens' | 'cost', limit, used }`。

### 5.4 fail-open 取舍

- **对话链路 fail-open**：Redis 不可用或计数异常时不阻断对话可用性，只记 warn 日志；避免缓存故障把正常用户一并挡在门外。风险：Redis 故障期间可能短暂超配额，后续可按高成本 Agent 评估改为 fail-closed。
- **控制面不依赖配额**：配置增删改、发布、删除等管理操作走权限码，不挂配额计数。
- 阈值当前由环境变量配置；按角色 / Agent 细分覆盖留待后续阶段。

## 6. 失败语义（审计写入）

- **best-effort，不阻断主流程**：审计写入失败只记 `logger.warn`（含 action、resource、requestId 与错误摘要），不抛出、不影响业务接口返回与状态码。
- 审计表自身不可用 / 序列化异常都被吞在 `record()` 内部；调用方不需要 try-catch。
- 单测必须覆盖：审计仓库写入抛错时，业务方法仍正常返回、业务异常仍按原类型抛出。
- 取舍：不做审计重试队列、不做本地落盘兜底；审计缺口以 warn 日志为线索，后续阶段再评估归档与补偿。

## 7. 代码落点（阶段 1）

| 层 | 文件 |
| --- | --- |
| 迁移（表 + 索引） | `apps/api/src/database/migrations/1796653000000-AgentAuditLog.ts` |
| 迁移（菜单 + 权限） | `apps/api/src/database/migrations/1796654000000-AgentAuditMenu.ts` |
| 实体 | `apps/api/src/modules/audit/entities/audit.entity.ts` |
| 服务（record / list / 脱敏 diff） | `apps/api/src/modules/audit/audit.service.ts` |
| 上下文（actor / ip / requestId 提取） | `apps/api/src/modules/audit/audit-context.ts` |
| 查询接口 | `apps/api/src/modules/audit/audit.controller.ts` |
| 模块 | `apps/api/src/modules/audit/audit.module.ts` |
| 前端页面 | `apps/web-admin/src/views/agent/audit/list.vue` |
| 前端 API 客户端 | `apps/web-admin/src/api/agent/audit.ts` 追加审计类型与请求函数 |

请求上下文复用既有口径：操作人取自 `request.user`（`@CurrentUser()`），IP 与 `x-request-id` 与 `log.interceptor` / 全局异常过滤器一致，不另造一套请求上下文。
