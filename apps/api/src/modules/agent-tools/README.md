# agent-tools

Agent 域工具体系：指标目录、SQL 守卫、只读查询池与各工具实现，可被任意 Agent 复用。不含 Agent 业务，只依赖运行上下文。

## 目录结构

```
agent-tools/
├── agent-tools.module.ts      # 模块装配：服务与工具注册
├── metric/                    # 指标域：目录、口径编译、取数 SQL、校验、导入导出
├── tool/                      # 工具域：运行上下文、注册 / 反查 / 试运行、工具实现
└── readonly-query.service.ts  # 独立只读连接池，metric 与 tool 共用
```

- `AgentToolsModule`：注册工具与服务，导出目录 / 洞察 / 预览 / 校验 / YAML / 只读查询 / 注册服务。
- `metric/`：`metric-catalog.service.ts` 指标目录检索与候选打分；`metric-validation.service.ts` 草稿校验；`metric-yaml.service.ts` YAML 导入导出（整批事务，一条不合法全不落库）；`metric-insights.service.ts` 指标页只读洞察（取数表元数据与近 7 天调用看板）；`metric-expression.ts` 结构化口径编译（聚合方式 + 度量列 + 参数化过滤条件）；`metric-window.ts` 周期对比窗口；`metric-disclosure.ts` 按不同主体数做小样本抑制与互补抑制；`metric-query.builder.ts` 取数 SQL 拼装；`metric-sql.guard.ts` SQL 白名单守卫；`metric-scope-policy.ts` / `metric-scope-sql.ts` / `metric-scope-fingerprint.ts` 表级取数范围策略、条件拼接与范围短指纹（与 `modules/data-scope` 的权限过滤是两回事）。
- `tool/`：`context.ts` 单次工具调用的运行上下文；`registry.service.ts` / `reference.service.ts` / `trial.service.ts` 工具注册、定义反查、只读试运行；`implementations/` 放六个工具实现（`clarify`、`describe_metric`、`query_metric`、`render_chart`、`search_metrics`、`search_knowledge`）。工具配置版本由 `sys_agent_tool_revision` 保存，回滚只复制快照并生成新版本，不删除历史。
- `readonly-query.service.ts`：独立只读连接池：事务只读、语句超时、外层 LIMIT。

## 涉及的表

- `sys_metric_definition`：指标目录；`sys_agent_tool`：工具当前配置；`sys_agent_tool_revision`：工具配置的不可变版本快照（均属 Agent 域实体，在此注册）。
- 只读查询白名单：`sys_user`、`sys_log`、`sys_login_log`、`sys_transfer_task`；其余表不允许取数。

## 对外接口

- 无独立 HTTP 接口。导出 `MetricCatalogService`、`MetricInsightsService`、`MetricPreviewService`、`MetricValidationService`、`MetricYamlService`、`ReadonlyQueryService`、`ToolRegistryService`；被 `agent/` 下 `core`、`chat`、`definition`、`eval`、`tool` import。

## 依赖与已知坑

- 依赖 `DataScopeModule`（取数过滤）、`KnowledgeModule`（知识库检索工具）、`MenuModule`、`AuditModule`（权限与留痕）。
- 模型只能传指标 key、时间与维度；表名与聚合表达式来自指标目录，守卫再做防御性校验，目录写脏也拼不出注入语句。
- 指标口径优先用结构化字段：`aggregation` + `measure` + `filters`，表达式由 `metric/metric-expression.ts` 编译；过滤值全部走参数占位，只有历史特殊写法才用 `aggregation=custom` 手写表达式。`expression` 在结构化口径下是编译缓存，不参与查询。
- 数据范围跟表走（`metric/metric-scope-policy.ts`），指标上不再有范围开关：未登记策略的表直接拒绝取数，新增表必须改代码。
- 日志 / 任务表按不可变主键（`user_id` / `operator_id`）关联 `sys_user`，并用 LEFT JOIN 保留主体已删除的历史行；不要改回按 `username` 关联。
- 只读池会话级 `transaction_read_only` + `statement_timeout` + 外层 LIMIT，避免慢查询拖垮主库；数据范围条件拼在 SQL 里，模型看不到也删不掉。
- 披露控制跟表策略走：取数 SQL 额外投影 `__subjects`（不同主体数），分组主体数少于 `minCellSize` 时隐藏，只隐藏一个分组时再做互补抑制；总量主体数不足时整次不返回数值。抑制只发生在取数与试算出口，不改变底层 SQL 的过滤。
- 范围指纹 `scopeFingerprint` 对部门排序后取 sha256 前 16 位，用于审计关联与后续缓存键，不暴露部门 ID。
- 指标取数支持 `grain`（`day` / `week` / `month`）与 `comparison`（`previous_period` / `previous_year`）：时间序列逐桶抑制，周期对比只对总量开放，对比窗口自身也走小样本抑制，避免用差值反推。
- 对话内每次 `query_metric` 落 `agent.metric.query` 审计（操作人、范围、范围指纹、指标、时间窗、可见行数、抑制分组数），试算落 `agent.metric.test`。
