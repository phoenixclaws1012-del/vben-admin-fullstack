import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AgentModelModule } from '../agent/model/model.module';
import { AuditModule } from '../audit/audit.module';
import { DataScopeModule } from '../data-scope/data-scope.module';
import { FilesModule } from '../files/files.module';
import { KnowledgeChunkEntity } from './entities/knowledge-chunk.entity';
import { KnowledgeDocumentEntity } from './entities/knowledge-document.entity';
import { KnowledgeIngestTaskEntity } from './entities/knowledge-ingest-task.entity';
import { KnowledgeAclService } from './knowledge-acl.service';
import { KnowledgeChunkingService } from './knowledge-chunking.service';
import { KnowledgeEmbeddingService } from './knowledge-embedding.service';
import { KnowledgeIngestService } from './knowledge-ingest.service';
import { KnowledgeParserService } from './knowledge-parser.service';
import { KnowledgeQueryExpandService } from './knowledge-query-expand.service';
import { KnowledgeSearchService } from './knowledge-search.service';
import { KnowledgeController } from './knowledge.controller';
import { KnowledgeService } from './knowledge.service';

/**
 * 知识库模块。
 *
 * 知识库不是 Agent，也不新增会话入口；检索工具在 P2.3 挂到统计 Agent。
 * 模型配置解析走 `AgentModelModule` 暴露的 resolver，本模块不直接注册 agent 实体。
 */
@Module({
  exports: [
    KnowledgeAclService,
    KnowledgeParserService,
    KnowledgeSearchService,
    KnowledgeService,
  ],
  imports: [
    AuditModule,
    DataScopeModule,
    FilesModule,
    AgentModelModule,
    TypeOrmModule.forFeature([
      KnowledgeChunkEntity,
      KnowledgeDocumentEntity,
      KnowledgeIngestTaskEntity,
    ]),
  ],
  controllers: [KnowledgeController],
  providers: [
    KnowledgeAclService,
    KnowledgeChunkingService,
    KnowledgeEmbeddingService,
    KnowledgeIngestService,
    KnowledgeParserService,
    KnowledgeQueryExpandService,
    KnowledgeSearchService,
    KnowledgeService,
  ],
})
export class KnowledgeModule {}
