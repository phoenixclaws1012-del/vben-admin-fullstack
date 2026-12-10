import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { DataScopeModule } from '../data-scope/data-scope.module';
import { KnowledgeChunkEntity } from './entities/knowledge-chunk.entity';
import { KnowledgeDocumentEntity } from './entities/knowledge-document.entity';
import { KnowledgeIngestTaskEntity } from './entities/knowledge-ingest-task.entity';
import { KnowledgeAclService } from './knowledge-acl.service';

/**
 * 知识库模块。
 *
 * P2.1 只提供表实体与 ACL；摄取、检索工具和页面在后续批次接入。
 * 知识库不是 Agent，也不新增会话入口。
 */
@Module({
  exports: [KnowledgeAclService, TypeOrmModule],
  imports: [
    DataScopeModule,
    TypeOrmModule.forFeature([
      KnowledgeChunkEntity,
      KnowledgeDocumentEntity,
      KnowledgeIngestTaskEntity,
    ]),
  ],
  providers: [KnowledgeAclService],
})
export class KnowledgeModule {}
