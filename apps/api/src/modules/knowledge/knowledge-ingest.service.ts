import type { KnowledgeChunk } from './knowledge-chunking.service';

import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, IsNull, Repository } from 'typeorm';

import { KnowledgeChunkEntity } from './entities/knowledge-chunk.entity';
import { KnowledgeDocumentEntity } from './entities/knowledge-document.entity';
import { KnowledgeIngestTaskEntity } from './entities/knowledge-ingest-task.entity';
import { KnowledgeChunkingService } from './knowledge-chunking.service';
import { KnowledgeEmbeddingService } from './knowledge-embedding.service';
import { KnowledgeParserService } from './knowledge-parser.service';

/** 摄取选项 */
export interface KnowledgeIngestOptions {
  /** 重建时版本 +1，并替换旧切片 */
  reindex?: boolean;
}

/**
 * 知识库摄取。
 *
 * 上传只落 `pending`，解析、切块、向量化在同一进程异步执行；
 * 失败保留文档与任务记录，不把异常堆栈写进库。P2.2 先用进程内队列，
 * 后续需要横向扩容时再替换为独立 worker。
 */
@Injectable()
export class KnowledgeIngestService implements OnModuleInit {
  private readonly logger = new Logger(KnowledgeIngestService.name);

  private readonly running = new Set<string>();

  constructor(
    @InjectRepository(KnowledgeDocumentEntity)
    private readonly documents: Repository<KnowledgeDocumentEntity>,
    @InjectRepository(KnowledgeIngestTaskEntity)
    private readonly tasks: Repository<KnowledgeIngestTaskEntity>,
    private readonly dataSource: DataSource,
    private readonly parser: KnowledgeParserService,
    private readonly chunking: KnowledgeChunkingService,
    private readonly embedding: KnowledgeEmbeddingService,
  ) {}

  /**
   * 入队；同一文档在同一进程内不并发摄取。
   *
   * @param documentId 文档 ID
   * @param options 选项
   */
  enqueue(documentId: string, options: KnowledgeIngestOptions = {}): boolean {
    if (this.running.has(documentId)) return false;
    this.running.add(documentId);
    setImmediate(() => {
      void this.ingest(documentId, options).finally(() => {
        this.running.delete(documentId);
      });
    });
    return true;
  }

  /**
   * 执行一次摄取；失败会落文档 failed 与任务 failed。
   *
   * @param documentId 文档 ID
   * @param options 选项
   */
  async ingest(
    documentId: string,
    options: KnowledgeIngestOptions = {},
  ): Promise<void> {
    const document = await this.documents.findOne({
      where: { id: documentId },
    });
    if (!document || document.deletedAt) return;
    if (!options.reindex && document.status === 'ready') return;
    if (!document.storagePath) {
      await this.documents.update(documentId, { status: 'failed' });
      return;
    }

    const task = await this.tasks.save(
      this.tasks.create({
        documentId,
        stage: 'parse',
        startedAt: new Date(),
      }),
    );
    await this.documents.update(documentId, { status: 'parsing' });

    try {
      const text = await this.parser.parse(document.storagePath);
      await this.updateStage(task.id, 'chunk');
      const chunks = this.chunking.chunk(text);
      if (chunks.length === 0) {
        throw new Error('文档没有可索引的文本');
      }

      await this.updateStage(task.id, 'embed');
      const vectors = await this.embedding.embedInBatches(
        chunks.map((item) => item.content),
      );
      if (vectors.length !== chunks.length) {
        throw new Error('向量条数与切片条数不一致');
      }

      await this.updateStage(task.id, 'index');
      await this.replaceChunks(documentId, chunks, vectors);

      const nextVersion = options.reindex
        ? Math.max(1, document.version) + 1
        : Math.max(1, document.version);
      await this.documents.update(documentId, {
        status: 'ready',
        version: nextVersion,
      });
      await this.tasks.update(task.id, {
        finishedAt: new Date(),
        stage: 'done',
      });
      // 切片换了，旧的查询向量不再对应当前语料，缓存整体作废。
      this.embedding.invalidateQueryCache();
    } catch (error) {
      const message = this.safeMessage(error);
      await this.documents.update(documentId, { status: 'failed' });
      await this.tasks.update(task.id, {
        error: message,
        finishedAt: new Date(),
        stage: 'failed',
      });
      this.logger.warn(`知识库摄取失败 ${documentId}：${message}`);
    }
  }

  /** 启动时补偿上次进程退出留下的 pending/parsing 文档 */
  async onModuleInit() {
    try {
      const rows = await this.documents.find({
        select: ['id'],
        where: { deletedAt: IsNull(), status: In(['parsing', 'pending']) },
      });
      for (const row of rows) this.enqueue(row.id);
    } catch (error) {
      this.logger.warn(`知识库启动补偿失败：${this.safeMessage(error)}`);
    }
  }

  /**
   * 事务内替换切片，旧切片在失败时回滚。
   *
   * @param documentId 文档 ID
   * @param chunks 切片
   * @param vectors 向量
   */
  private async replaceChunks(
    documentId: string,
    chunks: KnowledgeChunk[],
    vectors: number[][],
  ) {
    await this.dataSource.transaction(async (manager) => {
      await manager.delete(KnowledgeChunkEntity, { documentId });
      for (const [index, chunk] of chunks.entries()) {
        const vector = vectors[index];
        if (!vector || vector.length !== 1024) {
          throw new Error(`第 ${index + 1} 条向量维度不是 1024`);
        }
        await manager.query(
          `INSERT INTO "kb_chunk"
            ("document_id", "seq", "heading_path", "content", "token_count", "embedding")
           VALUES ($1, $2, $3, $4, $5, $6::vector)`,
          [
            documentId,
            chunk.seq,
            chunk.headingPath,
            chunk.content,
            chunk.tokenCount,
            `[${vector.join(',')}]`,
          ],
        );
      }
    });
  }

  /**
   * 只保留可读错误，不落堆栈和超长响应。
   *
   * @param error 异常
   */
  private safeMessage(error: unknown): string {
    const message = error instanceof Error ? error.message : String(error);
    return message.replaceAll(/\s+/g, ' ').slice(0, 500) || '未知错误';
  }

  /**
   * 更新任务阶段。
   *
   * @param taskId 任务 ID
   * @param stage 阶段
   */
  private async updateStage(taskId: string, stage: string) {
    await this.tasks.update(taskId, { stage });
  }
}
