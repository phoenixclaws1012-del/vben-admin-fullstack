import type { AuthUser } from '../../common/current-user.decorator';
import type { AuditContext } from '../audit/audit-context';

import { readFile } from 'node:fs/promises';
import { basename, extname } from 'node:path';

import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';

import { firstInt, firstString } from '../../common/query.util';
import { AUDIT_ACTION, AUDIT_RESOURCE } from '../audit/audit-actions';
import { EMPTY_AUDIT_CONTEXT } from '../audit/audit-context';
import { AgentAuditService } from '../audit/audit.service';
import { FilesService } from '../files/files.service';
import { KnowledgeListQueryDto, UploadKnowledgeDto } from './dto/knowledge.dto';
import { KnowledgeDocumentEntity } from './entities/knowledge-document.entity';
import { KnowledgeAclService } from './knowledge-acl.service';
import { KnowledgeIngestService } from './knowledge-ingest.service';
import { KnowledgeParserService } from './knowledge-parser.service';

/**
 * 还原被 multer 按 latin1 解码过的中文文件名。
 *
 * `file.originalname` 是 latin1 字符串，中文上传后存进 `sys_file.name`
 * 就是「å¶å¤æ¦」这种乱码；能无损还原才替换，还原不出来保持原值。
 *
 * @param name 原始文件名
 */
function fixFileName(name: string): string {
  if (!/[-ÿ]/u.test(name)) return name;
  const decoded = Buffer.from(name, 'latin1').toString('utf8');
  return decoded.includes('�') ? name : decoded;
}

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
    private readonly parser: KnowledgeParserService,
    private readonly audit?: AgentAuditService,
  ) {}

  /**
   * 校验用户能否读取某个文件对应的知识文档。
   *
   * 同一个文件可能被多篇文档引用（复制、重切），任一可读即放行。
   * 供 `/uploads/**` 的受控出口复用同一套 ACL，避免绕过文档权限裸链下载。
   *
   * @param fileId sys_file 主键
   * @param user 当前用户
   */
  async assertFileReadable(fileId: string, user: AuthUser) {
    const clause = await this.acl.buildClause(user);
    const params = [...clause.params, fileId];
    const rows = await this.dataSource.query(
      `SELECT 1 FROM "kb_document" d
       WHERE d.deleted_at IS NULL AND d.file_id = $${params.length}
         AND ${clause.sql}
       LIMIT 1`,
      params,
    );
    if (rows.length === 0) throw new ForbiddenException('无权访问该文件');
  }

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
  async reindex(id: string, user: AuthUser, auditContext?: AuditContext) {
    const document = await this.findAccessible(id, user);
    if (!document) throw new NotFoundException('文档不存在');
    const queued = this.ingest.enqueue(id, { reindex: true });
    if (!queued) throw new BadRequestException('文档正在处理中');
    await this.audit?.record({
      action: AUDIT_ACTION.KnowledgeReindex,
      after: { reindex: true, title: document.title },
      context: auditContext ?? EMPTY_AUDIT_CONTEXT,
      resourceId: String(document.id),
      resourceKey: document.title,
      resourceType: AUDIT_RESOURCE.Knowledge,
    });
    return { queued: true };
  }

  /**
   * 软删文档并释放文件引用。
   *
   * @param id 文档 ID
   * @param user 当前用户
   */
  async remove(id: string, user: AuthUser, auditContext?: AuditContext) {
    const document = await this.findAccessible(id, user);
    if (!document) throw new NotFoundException('文档不存在');
    await this.documents.update(id, { deletedAt: new Date() });
    if (document.fileId) {
      await this.files
        .adjustReference(document.fileId, -1)
        .catch(() => undefined);
    }
    await this.audit?.record({
      action: AUDIT_ACTION.KnowledgeDelete,
      before: {
        status: document.status,
        title: document.title,
        version: document.version,
      },
      after: {},
      context: auditContext ?? EMPTY_AUDIT_CONTEXT,
      resourceId: String(document.id),
      resourceKey: document.title,
      resourceType: AUDIT_RESOURCE.Knowledge,
    });
    return null;
  }

  /**
   * 文档原件信息。
   *
   * 切片是给检索用的，原件是给人核对「我是不是传对了」的：
   * Markdown/TXT 直接读原文，DOCX 用解析后的纯文本（浏览器内嵌不了 Word），
   * PDF 不在 JSON 里塞文本，交给 raw 接口流式返回，前端用 blob 内嵌。
   *
   * @param id 文档 ID
   * @param user 当前用户
   */
  async source(id: string, user: AuthUser) {
    const { document, file, kind, mime, size } = await this.resolveSource(
      id,
      user,
    );
    let text: null | string = null;
    if (kind === 'text') {
      text = await readFile(file.path, 'utf8').catch(() => null);
    } else if (kind === 'docx' && document.storage_path) {
      // findAccessible 走原生 SQL，列名保持 snake_case
      text = await this.parser.parse(document.storage_path).catch(() => null);
    }
    return {
      fileName: file.fileName,
      kind,
      mime,
      size,
      text,
      version: document.version,
    };
  }

  /**
   * 文档原件字节，给前端做 blob 预览或下载。
   *
   * @param id 文档 ID
   * @param user 当前用户
   */
  async sourceBuffer(id: string, user: AuthUser) {
    const { file, mime } = await this.resolveSource(id, user);
    const buffer = await readFile(file.path).catch(() => null);
    if (!buffer) throw new NotFoundException('原件文件已丢失');
    return { buffer, fileName: file.fileName, mime };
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
    auditContext?: AuditContext,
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
      await this.audit?.record({
        action: AUDIT_ACTION.KnowledgeUpload,
        after: {
          aclScope,
          sourceType: 'upload',
          status: 'pending',
          title,
          version: 1,
        },
        context: auditContext ?? EMPTY_AUDIT_CONTEXT,
        resourceId: String(document.id),
        resourceKey: title,
        resourceType: AUDIT_RESOURCE.Knowledge,
      });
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

  /**
   * 找到文档原件：先过 ACL，再取 sys_file 记录与磁盘路径。
   *
   * @param id 文档 ID
   * @param user 当前用户
   */
  private async resolveSource(id: string, user: AuthUser) {
    const document = await this.findAccessible(id, user);
    if (!document) throw new NotFoundException('文档不存在');
    if (!document.file_id) {
      throw new NotFoundException('该文档没有关联原件');
    }
    const rows: Array<{ mime: string; size: string }> =
      await this.dataSource.query(
        `SELECT mime, size FROM "sys_file" WHERE id = $1`,
        [document.file_id],
      );
    if (!rows[0]) throw new NotFoundException('该文档没有关联原件');
    const file = await this.files.downloadInfo(document.file_id);
    const fileName = fixFileName(
      file.fileName || basename(document.storage_path ?? ''),
    );
    const ext = extname(fileName).toLowerCase();
    let kind: 'docx' | 'pdf' | 'text' = 'text';
    if (ext === '.pdf') kind = 'pdf';
    else if (ext === '.docx') kind = 'docx';
    return {
      document,
      file: { fileName, path: file.path },
      kind,
      mime: rows[0].mime,
      size: Number(rows[0].size ?? 0),
    };
  }
}
