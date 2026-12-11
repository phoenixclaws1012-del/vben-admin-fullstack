import type { AuthUser } from '../../../common/current-user.decorator';

import { BadRequestException, Injectable } from '@nestjs/common';

import { FilesService } from '../../files/files.service';
import { KnowledgeParserService } from '../../knowledge/knowledge-parser.service';

/** 图片扩展名 */
const IMAGE_EXTS = new Set(['jpeg', 'jpg', 'png', 'webp']);
/** 文档扩展名 */
const DOCUMENT_EXTS = new Set(['docx', 'md', 'pdf', 'txt']);
/** 工作台附件允许的扩展名 */
const ALLOWED_EXTS = [...IMAGE_EXTS, ...DOCUMENT_EXTS];
/** 单文件大小上限（MB） */
const MAX_SIZE_MB = 20;
/** 单个文档抽取文本上限（字符） */
const MAX_CHARS_PER_FILE = 8000;
/** 本轮附件文本总量上限（字符） */
const MAX_TOTAL_CHARS = 20_000;

/** 附件元信息，随用户消息 parts 落库，刷新后仍可见 */
export interface AgentAttachmentMeta {
  /** 文件 ID */
  id: string;
  /** 扩展名（小写，不含点） */
  ext: string;
  /** 图片 / 文档 */
  kind: 'document' | 'image';
  /** MIME */
  mime: string;
  /** 文件名 */
  name: string;
  /** 字节数 */
  size: number;
  /** 访问地址 */
  url: string;
}

/**
 * 工作台附件。
 *
 * 复用既有 FilesService 落盘与计数、KnowledgeParserService 抽取文档文本，
 * 不另造一套存储；权限只要求 `Agent:Workspace:Use`，普通 Agent 用户可用。
 */
@Injectable()
export class AgentAttachmentService {
  constructor(
    private readonly files: FilesService,
    private readonly parser: KnowledgeParserService,
  ) {}

  /**
   * 把附件整理进本轮上下文：文档抽取文本并标注前缀；图片按模型视觉能力
   * 给提示，模型不支持时明确说明，不假装看图。
   *
   * @param attachments 附件元信息
   * @param vision 当前模型是否支持图片理解
   */
  async buildContext(
    attachments: AgentAttachmentMeta[],
    vision: boolean,
  ): Promise<string> {
    if (attachments.length === 0) return '';
    const parts: string[] = [];

    for (const attachment of attachments) {
      if (attachment.kind === 'image') {
        if (!vision) {
          parts.push(
            `[附件: ${attachment.name}] 当前模型不支持图片理解，未能读取这张图片。`,
          );
        }
        // 视觉支持时图片由上下文消息以 image part 传递，文本里只保留文件名标注
        continue;
      }
      const file = await this.files.detail(attachment.id);
      try {
        const parsed = await this.parser.parse(file.storageKey);
        const text = parsed.slice(0, MAX_CHARS_PER_FILE);
        parts.push(`[附件: ${attachment.name}]\n${text}`);
      } catch (error) {
        const reason =
          error instanceof BadRequestException ? error.message : '文档解析失败';
        parts.push(`[附件: ${attachment.name}] ${reason}`);
      }
    }

    return parts.join('\n\n').slice(0, MAX_TOTAL_CHARS);
  }

  /**
   * 上传附件，返回元信息。
   *
   * @param file multer 解析出的文件
   * @param user 当前登录用户
   */
  async upload(
    file: Express.Multer.File | undefined,
    user: AuthUser,
  ): Promise<AgentAttachmentMeta> {
    const saved = await this.files.upload(file, user, 'agent-workspace', {
      allowedExts: ALLOWED_EXTS,
      maxSizeMb: MAX_SIZE_MB,
    });
    const ext = saved.name.split('.').pop()?.toLowerCase() ?? '';
    const kind = IMAGE_EXTS.has(ext) ? 'image' : 'document';
    return {
      ext,
      id: saved.id,
      kind,
      mime: saved.mime,
      name: saved.name,
      size: saved.size,
      url: saved.url,
    };
  }
}
