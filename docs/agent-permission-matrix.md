# Agent 接口权限矩阵

> **本文件由脚本生成，请勿手工修改。**
>
> 生成命令：`node scripts/agent-permission-matrix.mjs --write`
>
> 数据来源：`apps/api/src/modules/**` 控制器装饰器、`apps/api/src/seed/seed-data.ts` 与 `apps/api/src/database/migrations/`。

## 角色口径

- **super（超级管理员）**：守卫放行全部权限码，所有 Agent 接口均可访问。
- **admin（管理员）**：仅可访问授权集合内的菜单/按钮对应接口；下表按种子与迁移授权逐项标注。
- **普通（user / guest）**：未授予任何 Agent 权限码，Agent 配置/运维接口均不可访问。

## 接口 × 权限码 × 角色

| 方法 | 接口 | 权限码 | super | admin | 普通 |
| ---- | ---- | ------ | ----- | ----- | ---- |

| GET | `/agent/artifact/:id` | Agent:Workspace:Use | ✓ | ✓ | — | | GET | `/agent/audit/list` | Agent:Audit:List | ✓ | ✓ | — | | POST | `/agent/chat` | Agent:Workspace:Use | ✓ | ✓ | — | | POST | `/agent/chat/:sessionId/stop` | Agent:Workspace:Use | ✓ | ✓ | — | | GET | `/agent/chat/:sessionId/stream` | Agent:Workspace:Use | ✓ | ✓ | — | | POST | `/agent/definition` | Agent:Definition:Edit | ✓ | ✓ | — | | DELETE | `/agent/definition/:id` | Agent:Definition:Edit | ✓ | ✓ | — | | PUT | `/agent/definition/:id` | Agent:Definition:Edit | ✓ | ✓ | — | | POST | `/agent/definition/:id/publish` | Agent:Definition:Publish | ✓ | — | — | | POST | `/agent/definition/:id/unpublish` | Agent:Definition:Edit | ✓ | ✓ | — | | DELETE | `/agent/definition/:id/versions` | Agent:Definition:Edit | ✓ | ✓ | — | | GET | `/agent/definition/list` | Agent:Definition:List | ✓ | ✓ | — | | POST | `/agent/eval/case` | Agent:Definition:Edit | ✓ | ✓ | — | | DELETE | `/agent/eval/case/:id` | Agent:Definition:Edit | ✓ | ✓ | — | | PUT | `/agent/eval/case/:id` | Agent:Definition:Edit | ✓ | ✓ | — | | GET | `/agent/eval/case/list` | Agent:Definition:List | ✓ | ✓ | — | | POST | `/agent/eval/run` | Agent:Definition:List | ✓ | ✓ | — | | DELETE | `/agent/knowledge/:id` | Agent:Knowledge:Delete | ✓ | ✓ | — | | GET | `/agent/knowledge/:id` | Agent:Knowledge:List | ✓ | ✓ | — | | GET | `/agent/knowledge/:id/chunks` | Agent:Knowledge:List | ✓ | ✓ | — | | POST | `/agent/knowledge/:id/reindex` | Agent:Knowledge:Reindex | ✓ | ✓ | — | | GET | `/agent/knowledge/:id/source` | Agent:Knowledge:List | ✓ | ✓ | — | | GET | `/agent/knowledge/:id/source/raw` | Agent:Knowledge:List | ✓ | ✓ | — | | POST | `/agent/knowledge/search` | Agent:Knowledge:Search | ✓ | ✓ | — | | POST | `/agent/metric` | Agent:Metric:Create | ✓ | ✓ | — | | DELETE | `/agent/metric/:id` | Agent:Metric:Delete | ✓ | — | — | | PUT | `/agent/metric/:id` | Agent:Metric:Edit | ✓ | ✓ | — | | POST | `/agent/metric/:id/test` | Agent:Metric:Edit | ✓ | ✓ | — | | GET | `/agent/metric/list` | Agent:Metric:List | ✓ | ✓ | — | | POST | `/agent/model` | Agent:Model:Create | ✓ | ✓ | — | | DELETE | `/agent/model/:id` | Agent:Model:Delete | ✓ | — | — | | PUT | `/agent/model/:id` | Agent:Model:Edit | ✓ | ✓ | — | | GET | `/agent/model/:id/references` | Agent:Model:List | ✓ | ✓ | — | | POST | `/agent/model/:id/test` | Agent:Model:Edit | ✓ | ✓ | — | | GET | `/agent/model/list` | Agent:Model:List | ✓ | ✓ | — | | POST | `/agent/model/provider` | Agent:Model:Create | ✓ | ✓ | — | | PUT | `/agent/model/provider/:id` | Agent:Model:Edit | ✓ | ✓ | — | | GET | `/agent/model/provider/list` | Agent:Model:List | ✓ | ✓ | — | | POST | `/agent/run/:id/replay` | Agent:Workspace:Use | ✓ | ✓ | — | | GET | `/agent/run/:id/spans` | Agent:Run:List | ✓ | ✓ | — | | GET | `/agent/run/export` | Agent:Run:List | ✓ | ✓ | — | | GET | `/agent/run/list` | Agent:Run:List | ✓ | ✓ | — | | GET | `/agent/run/summary` | Agent:Run:List | ✓ | ✓ | — | | GET | `/agent/session/:id/messages` | Agent:Workspace:Use | ✓ | ✓ | — | | GET | `/agent/session/list` | Agent:Workspace:Use | ✓ | ✓ | — | | PUT | `/agent/tool/:id` | Agent:Tool:Edit | ✓ | ✓ | — | | GET | `/agent/tool/:id/references` | Agent:Tool:List | ✓ | ✓ | — | | POST | `/agent/tool/:id/trial` | Agent:Tool:List | ✓ | ✓ | — | | GET | `/agent/tool/list` | Agent:Tool:List | ✓ | ✓ | — |

共 49 个接口。
