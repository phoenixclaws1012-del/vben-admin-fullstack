# knowledge

知识库域：文档上传、解析、切片、向量化、入库与双路召回，ACL 在 SQL 层过滤。完整链路见 `docs/agent-kb-rag-pipeline.md`。

## 模块 / 目录

- `KnowledgeService`：上传、列表、详情、切片预览、原件下载、重建与软删。
- `KnowledgeParserService` / `KnowledgeChunkingService` / `KnowledgeEmbeddingService`：解析规范化、标题对齐切片、批量向量化与维度校验。
- `KnowledgeIngestService`：进程内队列摄取，事务内整体替换切片，启动补偿。
- `KnowledgeSearchService` / `KnowledgeAclService` / `KnowledgeQueryExpandService`：双路召回融合与章节回带、可见范围条件、查询改写。

## 涉及的表

- `kb_document`：文档主表（状态机、版本、ACL 范围、原件路径）；`kb_chunk`：切片与向量（标题路径、正文、token 数、1024 维向量）。
- `kb_ingest_task`：摄取任务阶段与错误摘要；向量模型与密钥经 `AgentModelModule` 暴露的 `AgentModelResolverService` 解析（间接读 `sys_agent_model` / `sys_agent_model_provider`），本模块不注册这两张表。

## 对外接口

- `agent/knowledge`：`upload`、`list`、`:id`、`:id/chunks`、`:id/source`、`:id/source/raw`、`:id/reindex`、`:id` 删除、`search`；导出 `KnowledgeAclService`、`KnowledgeParserService`、`KnowledgeSearchService`、`KnowledgeService`。

## 依赖与已知坑

- 依赖 `DataScopeModule`（检索过滤）、`FilesModule`（原件存储）、`AuditModule`（留痕）；上传后文档为 `pending`，解析向量化在后台跑，前端必须轮询 `status`。
- 向量维度 1024 是库级不变量，不符直接抛错回滚；扫描件 OCR 未接、旧 `.doc` 不支持。
- 摄取是进程内队列，横向扩容需换独立 worker；正文原样透传，靠提示词约束模型不执行资料内指令。
