import type { AuthUser } from '../../common/current-user.decorator';

import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';

import { firstInt, firstString } from '../../common/query.util';
import { FilesService } from '../files/files.service';
import { KnowledgeListQueryDto, UploadKnowledgeDto } from './dto/knowledge.dto';
import { KnowledgeDocumentEntity } from './entities/knowledge-document.entity';
import { KnowledgeAclService } from './knowledge-acl.service';
import { KnowledgeIngestService } from './knowledge-ingest.service';

/**
 * 知识库文档服务。
 *
 * 上传只做元信息与入队，解析/向量化交给 `KnowledgeIngestService`。
 * 列表直接走 ACL SQL，先过滤再分页，不把数据取回内存后再筛。
 */
@Injectable()
export class KnowledgeService {
  constructor(
    @InjectRepository(KnowledgeDocumentEntity)
    private readonly documents: Repository<KnowledgeDocumentEntity>,
    private readonly dataSource: DataSource,
    private readonly files: FilesService,
    private readonly acl: KnowledgeAclService,
    private readonly ingest: KnowledgeIngestService,
  ) {}

  /**
   * 文档切片列表，用于页面内预览原文。
   *
   * 只返回已解析出的切片文本，不读磁盘文件：
   * PDF/DOCX 前端无法直接渲染，切片才是真正参与检索、也是引用指向的内容。
   *
   * @param id 文档 ID
   * @param user 当前用户
   */
  async chunks(id: string, user: AuthUser) {
    const document = await this.findAccessible(id, user);
    if (!document) throw new NotFoundException('文档不存在');
    return this.dataSource.query(
      `SELECT c.id AS "chunkId", c.seq, c.heading_path AS "headingPath",
              c.content, c.token_count AS "tokenCount",
              c.page_from AS "pageFrom", c.page_to AS "pageTo"
       FROM "kb_chunk" c
       WHERE c.document_id = $1
       ORDER BY c.seq ASC`,
      [id],
    );
  }

  /**
   * 文档详情，用于引用回到原文。
   *
   * @param id 文档 ID
   * @param user 当前用户
   */
  async detail(id: string, user: AuthUser) {
    const clause = await this.acl.buildClause(user);
    const params = [...clause.params, id];
    const rows = await this.dataSource.query(
      `SELECT d.id, d.title, d.status, d.version, d.acl_scope AS "aclScope",
              d.owner_dept_id AS "ownerDeptId", d.file_id AS "fileId",
              d.created_at AS "createdAt", d.updated_at AS "updatedAt",
              f.url AS "fileUrl"
       FROM "kb_document" d
       LEFT JOIN "sys_file" f ON f.id = d.file_id
       WHERE d.deleted_at IS NULL AND ${clause.sql}
         AND d.id = $${params.length}
       LIMIT 1`,
      params,
    );
    if (!rows[0]) throw new NotFoundException('文档不存在');
    return rows[0];
  }

  /**
   * 分页查询可见文档。
   *
   * @param query 查询参数
   * @param user 当前用户
   */
  async list(query: KnowledgeListQueryDto, user: AuthUser) {
    const page = Math.max(1, firstInt(query.page, 1));
    const pageSize = Math.min(100, Math.max(1, firstInt(query.pageSize, 20)));
    const keyword = firstString(query.keyword)?.trim();
    const status = firstString(query.status)?.trim();
    const clause = await this.acl.buildClause(user);
    const params: unknown[] = [...clause.params];
    const where = [`d.deleted_at IS NULL`, clause.sql];

    if (status) {
      params.push(status);
      where.push(`d.status = $${params.length}`);
    }
    if (keyword) {
      params.push(`%${keyword}%`);
      where.push(`d.title ILIKE $${params.length}`);
    }

    const fromSql = `FROM "kb_document" d`;
    const whereSql = `WHERE ${where.join(' AND ')}`;
    const countRows = await this.dataSource.query(
      `SELECT count(*)::int AS total ${fromSql} ${whereSql}`,
      params,
    );
    const dataParams = [...params, pageSize, (page - 1) * pageSize];
    const items = await this.dataSource.query(
      `SELECT d.id, d.title, d.source_type AS "sourceType", d.status,
              d.acl_scope AS "aclScope", d.owner_dept_id AS "ownerDeptId",
              d.version, d.created_at AS "createdAt", d.updated_at AS "updatedAt",
              d.file_id AS "fileId", f.url AS "fileUrl",
              (SELECT count(*)::int FROM "kb_chunk" c
                WHERE c.document_id = d.id) AS "chunkCount",
              (SELECT t.error FROM "kb_ingest_task" t
                WHERE t.document_id = d.id
                ORDER BY t.started_at DESC NULLS LAST, t.id DESC
                LIMIT 1) AS "lastError"
       ${fromSql}
       LEFT JOIN "sys_file" f ON f.id = d.file_id
       ${whereSql}
       ORDER BY d.created_at DESC, d.id DESC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      dataParams,
    );
    return { items, total: Number(countRows[0]?.total ?? 0) };
  }

  /**
   * 重建单个文档。
   *
   * @param id 文档 ID
   * @param user 当前用户
   */
  async reindex(id: string, user: AuthUser) {
    const document = await this.findAccessible(id, user);
    if (!document) throw new NotFoundException('文档不存在');
    const queued = this.ingest.enqueue(id, { reindex: true });
    if (!queued) throw new BadRequestException('文档正在处理中');
    return { queued: true };
  }

  /**
   * 软删文档并释放文件引用。
   *
   * @param id 文档 ID
   * @param user 当前用户
   */
  async remove(id: string, user: AuthUser) {
    const document = await this.findAccessible(id, user);
    if (!document) throw new NotFoundException('文档不存在');
    await this.documents.update(id, { deletedAt: new Date() });
    if (document.fileId) {
      await this.files
        .adjustReference(document.fileId, -1)
        .catch(() => undefined);
    }
    return null;
  }

  /**
   * 上传并创建知识库文档。
   *
   * @param file multer 文件
   * @param user 当前用户
   * @param input 表单
   */
  async upload(
    file: Express.Multer.File | undefined,
    user: AuthUser,
    input: UploadKnowledgeDto = {},
  ) {
    const savedFile = await this.files.upload(file, user, 'knowledge', {
      allowedExts: ['docx', 'md', 'markdown', 'pdf', 'txt'],
      maxSizeMb: 20,
    });
    const title =
      input.title?.trim() ||
      savedFile.name.replace(/\.[^.]+$/, '').slice(0, 255) ||
      '未命名文档';
    const aclScope =
      input.aclScope?.trim() || (user.deptId ? `dept:${user.deptId}` : 'all');
    if (
      aclScope !== 'all' &&
      !/^(?:role|dept):[^,]+(?:,(?:role|dept):[^,]+)*$/.test(aclScope)
    ) {
      throw new BadRequestException('可见范围格式不正确');
    }

    try {
      const document = await this.documents.save(
        this.documents.create({
          aclScope,
          createdBy: user.id,
          fileId: savedFile.id,
          ownerDeptId: user.deptId ?? null,
          sourceType: 'upload',
          status: 'pending',
          storagePath: savedFile.storageKey,
          title,
          version: 1,
        }),
      );
      await this.files.adjustReference(savedFile.id, 1);
      this.ingest.enqueue(document.id);
      return document;
    } catch (error) {
      // 元信息失败时释放刚上传的文件，避免孤儿文件
      await this.files.remove(savedFile.id).catch(() => undefined);
      throw error;
    }
  }

  /**
   * 按 ACL 查文档，避免先按 ID 取回再判断。
   *
   * @param id 文档 ID
   * @param user 当前用户
   */
  private async findAccessible(id: string, user: AuthUser) {
    const clause = await this.acl.buildClause(user);
    const params = [...clause.params, id];
    const rows = await this.dataSource.query(
      `SELECT d.* FROM "kb_document" d
       WHERE d.deleted_at IS NULL AND ${clause.sql}
         AND d.id = $${params.length}
       LIMIT 1`,
      params,
    );
    return rows[0] ?? null;
  }
}
