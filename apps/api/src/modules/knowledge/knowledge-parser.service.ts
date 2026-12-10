import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';

import { BadRequestException, Injectable } from '@nestjs/common';

import { FileStorageService } from '../files/file-storage.service';

/**
 * 知识库文档解析。
 *
 * P2.2 先支持 UTF-8 的 Markdown/TXT；PDF 文本层和 Word 放到后续批次，
 * 未支持的类型直接失败并记录可读原因，不把二进制写进切片。
 */
@Injectable()
export class KnowledgeParserService {
  constructor(private readonly storage: FileStorageService) {}

  /**
   * 读取并规范化文档文本。
   *
   * @param storagePath 文件存储键
   */
  async parse(storagePath: string): Promise<string> {
    const ext = extname(storagePath).toLowerCase();
    if (!['.markdown', '.md', '.txt'].includes(ext)) {
      throw new BadRequestException(
        `暂不支持 ${ext || '未知'} 文件解析，当前支持 Markdown/TXT`,
      );
    }
    const buffer = await readFile(this.storage.resolve(storagePath));
    if (buffer.includes(0)) {
      throw new BadRequestException('文件不是可解析的文本文件');
    }
    return buffer
      .toString('utf8')
      .replace(/^\uFEFF/, '')
      .replaceAll(/\r\n?/g, '\n')
      .trim();
  }
}
