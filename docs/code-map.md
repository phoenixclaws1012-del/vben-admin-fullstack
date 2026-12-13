# 代码地图

按「我要改什么」查，不按目录背。路径都相对仓库根。

## 1. 系统管理

| 要改什么 | 去哪里 |
| --- | --- |
| 登录、刷新、登出、登录锁定 | `apps/api/src/modules/auth/auth.controller.ts`、`auth.service.ts`、`session.service.ts` |
| JWT 校验、权限码拦截 | `apps/api/src/modules/auth/auth.guard.ts`、`permissions.guard.ts` |
| 用户 / 角色 / 部门 / 岗位 | `apps/api/src/modules/{users,roles,depts,posts}/`；实体在各自 `entities/` |
| 菜单、动态路由、按钮权限码 | 后端菜单表（`seed/seed-data.ts` + `migrations/`）；接口在 `modules/menu/`；系统页静态路由在 `apps/web-admin/src/router/routes/modules/system.ts` |
| 五档数据范围、多角色合并 | `apps/api/src/modules/data-scope/`；规则见 `docs/data-scope.md` |
| 字典 / 参数 / 公告 / 定时任务 | `apps/api/src/modules/{dict,config,notice,job}/` |
| 文件上传、下载鉴权、引用计数 | `apps/api/src/modules/files/`（`file-storage.service.ts`、`upload-access.handler.ts`） |
| CSV / XLSX 导入导出、失败行重导 | `apps/api/src/modules/transfer/`、`apps/api/src/modules/csv/` |
| 操作日志 / 登录日志 / 归档 | `apps/api/src/modules/log/` |
| 服务监控 / 在线用户 / 缓存 | `apps/api/src/modules/{monitor,online,cache}/` |

## 2. Agent 运行时

| 要改什么 | 去哪里 |
| --- | --- |
| 对话入口、SSE 流、断线续流、停止 | `apps/api/src/modules/agent/chat/`（`chat.controller.ts`、`chat.service.ts`、`stream-hub.ts`） |
| 上下文 8k 预算、摘要、查询改写 | `apps/api/src/modules/agent/context/` |
| 工具循环、超时、降级、数值溯源 | `apps/api/src/modules/agent/runtime/`（`agent-runtime.service.ts`、`numeric-provenance.ts`、`model-factory.ts`） |
| 会话路由（规则 + 小模型兜底） | `apps/api/src/modules/agent/router/agent-router.service.ts` |
| 定义、版本派生、发布 / 下线 | `apps/api/src/modules/agent/definition/`（`agent-definition.service.ts`、`config.controller.ts`） |
| 发布门槛、golden set 回归 | `apps/api/src/modules/agent/eval/agent-evaluation.service.ts` |
| 模型 / 供应商配置 | `apps/api/src/modules/agent/definition/agent-config.service.ts`、`model/`（`model-test.controller.ts`、`model-test.service.ts`） |
| 模型端点解析（密钥 / baseUrl / modelId，知识库复用） | `apps/api/src/modules/agent/model/model-resolver.service.ts`（`AgentModelResolverService`，经 `AgentModelModule` 导出） |
| 工具注册、试运行、引用反查 | `apps/api/src/modules/agent-tools/tool/`（`registry.service.ts`、`trial.service.ts`） |
| 指标目录、同义词打分 | `apps/api/src/modules/agent-tools/metric/metric-catalog.service.ts` |
| 指标 SQL 构造与守卫 | `apps/api/src/modules/agent-tools/metric/`（`metric-query.builder.ts`、`metric-sql.guard.ts`、`metric-scope-sql.ts`） |
| 配额与限流 | `apps/api/src/modules/agent/quota/` |
| 配置变更审计 | `apps/api/src/modules/audit/` |
| 运行重放 | `apps/api/src/modules/agent/replay/` |
| run / span 落库与导出 | `apps/api/src/modules/agent/trace/`；artifact 存 `artifact/` |

## 3. 知识库

| 要改什么 | 去哪里 |
| --- | --- |
| 上传、文档列表、重试、切片查看 | `apps/api/src/modules/knowledge/knowledge.controller.ts`、`knowledge.service.ts` |
| 解析（md/docx/pdf）、错误文案 | `apps/api/src/modules/knowledge/knowledge-parser.service.ts` |
| 切片（200 token、标题、伪标题、重叠） | `apps/api/src/modules/knowledge/knowledge-chunking.service.ts` |
| 向量化、批大小、重试、维度校验 | `apps/api/src/modules/knowledge/knowledge-embedding.service.ts`（模型与密钥来自 `agent/model/model-resolver.service.ts`） |
| 入库、状态机、启动补偿 | `apps/api/src/modules/knowledge/knowledge-ingest.service.ts` |
| 双路召回、RRF、章节回带 | `apps/api/src/modules/knowledge/knowledge-search.service.ts` |
| 文档 ACL | `apps/api/src/modules/knowledge/knowledge-acl.service.ts` |
| 切片参数与链路说明 | `docs/agent-kb-rag-pipeline.md` |

## 4. 评测与脚本

| 要改什么 | 去哪里 |
| --- | --- |
| 召回评测（Recall / MRR / 空召回 / ACL） | `apps/api/scripts/knowledge-recall-eval.ts`、`apps/api/test/fixtures/knowledge-eval/golden-set.json` |
| 提示注入评测 | `apps/api/scripts/knowledge-injection-eval.ts`、`.../injection/cases.json` |
| 工具选对率评测 | `apps/api/scripts/agent-tool-choice-eval.ts` |
| 知识库压测 | `apps/api/scripts/knowledge-load-test.ts` |
| Agent 数据完整性巡检 | `apps/api/scripts/agent-integrity-check.ts` |
| 指标选择单测（50 条） | `apps/api/src/modules/agents/statistics/statistics-routing.spec.ts` + `eval/statistics.golden.jsonl` |
| 评测报告 | `docs/reports/`（脚本生成，勿手改） |

## 5. 前端页面

| 要改什么 | 去哪里 |
| --- | --- |
| Agent 工作台 / 对话 | `apps/web-admin/src/views/agent/workspace/`（`chat/` 放消息与输入，`modules/` 放 artifact 与阶段条） |
| Agent 定义、版本、评测用例 | `apps/web-admin/src/views/agent/definition/` |
| 知识库 | `apps/web-admin/src/views/agent/knowledge/` |
| 指标 / 模型 / 工具 | `apps/web-admin/src/views/agent/{metric,model,tool}/` |
| 运行记录 / 审计 | `apps/web-admin/src/views/agent/{run,audit}/` |
| 系统管理页面 | `apps/web-admin/src/views/system/{access,notify,ops,settings}/<page>/` |
| 接口请求 | `apps/web-admin/src/api/system/*.ts`、`apps/web-admin/src/api/agent/*.ts`（按域拆，`index.ts` 汇总） |
| 表格 / 表单适配、列渲染器 | `apps/web-admin/src/adapter/vxe-table.ts`、`adapter/component/index.ts` |
| 列表工具栏布局 | `apps/web-admin/src/components/table-toolbar.vue`（约定见 `docs/structure.md`） |
| 登录页、布局、偏好 | `apps/web-admin/src/views/_core/`、`layouts/`、`preferences.ts` |
| 新增页面菜单与路由 | 系统页改 `router/routes/modules/system.ts`；Agent 页改后端菜单种子（`component: '/agent/<page>/index'`） |

## 6. 基础设施

| 要改什么 | 去哪里 |
| --- | --- |
| 统一响应、异常映射 | `apps/api/src/common/response.ts`、`all-exceptions.filter.ts` |
| 分页、日期、富文本清洗工具 | `apps/api/src/common/query.util.ts`、`date.util.ts`、`rich-text.util.ts` |
| 某个模块管什么、涉及哪些表 | `apps/api/src/modules/<module>/README.md`（27 个模块各一份） |
| 表实体定义 | `apps/api/src/modules/<module>/entities/*.entity.ts`；Agent 域（`sys_agent_*` / `sys_metric_*`）统一在 `modules/agent/entities/` |
| 数据库迁移 | `apps/api/src/database/migrations/`，流程见 `docs/migrations.md` |
| 种子数据（权限码、菜单、演示数据） | `apps/api/src/seed/seed-data.ts` |
| 部署 / 2C2G 打包 | `scripts/deploy/`、`docs/deploy.md` |
| 测试怎么跑 | `docs/testing.md` |
| API e2e（jest，真起 `AppModule` 含 Agent 工具链） | `apps/api/test/jest-e2e.json`、`apps/api/test/*.e2e-spec.ts`；ESM-only 依赖放行规则见 `docs/structure.md` §7 D7 |
| 目录规范 / 新增页面 | `docs/structure.md` |

## 7. 按症状找

| 症状 | 先看 |
| --- | --- |
| 某个按钮不显示 / 接口 403 | `docs/permissions.md`，再跑 `pnpm check:permissions` |
| 列表看到别的部门数据 | `modules/data-scope/`，再确认接口有没有 `@ScopedList()` |
| 知识库问不出来 | `knowledge-search.service.ts` 的阈值与 RRF；先跑 `knowledge:recall-eval` |
| 回答里的数字对不上 | `runtime/numeric-provenance.ts`，再看 `query_metric` 的 SQL 构造 |
| SSE 断流 / 停止不生效 | `chat/stream-hub.ts`、`chat/chat.service.ts` 的 stop 分支 |
| 发布被拒（422） | `eval/agent-evaluation.service.ts` 的 85% 门槛与库内用例 |
| 导入失败行看不到原因 | `modules/transfer/` 的失败行落库与导出 |
| 实体放错位置 / 跨域引用了别的域的实体 / 新模块没写 README | 跑 `pnpm check:structure`，规则见 `docs/structure.md` §2.2 |
| e2e 报 `Cannot use import statement outside a module` | 新引入的 ESM-only 依赖没放行：`apps/api/test/jest-e2e.json` 的 `transformIgnorePatterns`（pnpm `.pnpm` 路径要一起匹配） |
