# audit

Agent 操作审计：记录配置与运维类操作的 before/after 留痕，提供只读列表；导出 service 供 Agent 定义、工具、模型、知识库等模块埋点复用。

## 涉及的表

| 表名                  | 实体               |
| --------------------- | ------------------ |
| `sys_agent_audit_log` | `AgentAuditEntity` |

## 对外接口

- `agent` 前缀：`GET /agent/audit/list`，变更记录列表（权限码 `Agent:Audit:List`，数据范围守卫）。
- 导出服务：`AgentAuditService`，供其他模块写审计记录，不在 controller 暴露。

## 依赖

- `DataScopeModule`：列表走数据范围守卫。
- `TypeOrmModule.forFeature`：注册本模块实体。

## 已知坑

- 写入 best-effort，脱敏失败不阻断业务；密钥类字段永不入库，prompt 只存长度与摘要。
- 快照有嵌套深度、数组条数、字符串长度上限（见 `audit.service.ts`）。
