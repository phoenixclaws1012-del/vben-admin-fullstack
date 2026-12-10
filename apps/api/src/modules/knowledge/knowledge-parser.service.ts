import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';

import { BadRequestException, Injectable } from '@nestjs/common';
import mammoth from 'mammoth';
import pdfParse from 'pdf-parse';

import { FileStorageService } from '../files/file-storage.service';

/** 可直接按 UTF-8 读取的文本格式 */
const TEXT_EXTENSIONS = new Set(['.markdown', '.md', '.txt']);

/** 支持解析的文档格式；`.doc` 是旧二进制格式，暂不混入 */
const SUPPORTED_EXTENSIONS = new Set([...TEXT_EXTENSIONS, '.docx', '.pdf']);

/** PDF 解析兜底超时，避免异常文件长时间占用进程 */
const PDF_PARSE_TIMEOUT_MS = 30_000;

/**
 * 知识库文档解析。
 *
 * 支持 Markdown/TXT 文本、PDF 文本层和 Word（.docx）。
 * 扫描件 PDF 当前不做 OCR，会返回可读原因；解析结果只保留纯文本，
 * 不把二进制、页眉页脚样式或解析器堆栈写进切片。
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
    if (!SUPPORTED_EXTENSIONS.has(ext)) {
      throw new BadRequestException(
        `暂不支持 ${ext || '未知'} 文件解析，当前支持 Markdown/TXT/PDF/DOCX`,
      );
    }

    const buffer = await readFile(this.storage.resolve(storagePath));
    if (ext === '.pdf') return this.parsePdf(buffer);
    if (ext === '.docx') return this.parseDocx(buffer);
    return this.parseText(buffer);
  }

  /**
   * 统一换行、去 BOM 和空字符，并压掉多余空行。
   *
   * @param value 原始文本
   * @param emptyMessage 空文本提示
   */
  private normalizeText(value: string, emptyMessage: string): string {
    const text = value
      .replace(/^\uFEFF/, '')
      .replaceAll(/\r\n?/g, '\n')
      .replaceAll('\u0000', '')
      .replaceAll(/[ \t]+$/gm, '')
      .replaceAll(/\n{3,}/g, '\n\n')
      .trim();
    if (text.length === 0) throw new BadRequestException(emptyMessage);
    return text;
  }

  /**
   * 解析 Word 正文；只取纯文本，不保留批注和复杂版式。
   *
   * @param buffer 文件内容
   */
  private async parseDocx(buffer: Buffer): Promise<string> {
    try {
      const result = await mammoth.extractRawText({ buffer });
      return this.normalizeText(result.value, 'Word 文档没有可索引的文本');
    } catch (error) {
      if (error instanceof BadRequestException) throw error;
      throw new BadRequestException(
        'Word 文档解析失败，请确认文件为未加密的 .docx 且内容完整',
      );
    }
  }

  /**
   * 解析 PDF 文本层；扫描件没有文本时直接提示 OCR，不返回空文档。
   *
   * @param buffer 文件内容
   */
  private async parsePdf(buffer: Buffer): Promise<string> {
    let timer: NodeJS.Timeout | undefined;
    try {
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new BadRequestException('PDF 解析超时，请拆分文件后重新上传'));
        }, PDF_PARSE_TIMEOUT_MS);
        timer.unref();
      });
      const result = await Promise.race([pdfParse(buffer), timeout]);
      return this.normalizeText(
        result.text,
        'PDF 没有可提取的文本层，可能是扫描件，请先 OCR 后再上传',
      );
    } catch (error) {
      if (error instanceof BadRequestException) throw error;
      const message = error instanceof Error ? error.message : '';
      if (/encrypt|password/i.test(message)) {
        throw new BadRequestException('PDF 已加密，请解除密码后重新上传');
      }
      throw new BadRequestException(
        'PDF 解析失败，请确认文件完整且包含可复制文本',
      );
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  /**
   * 解析 UTF-8 文本；含 NUL 的文件按二进制拒绝。
   *
   * @param buffer 文件内容
   */
  private parseText(buffer: Buffer): string {
    if (buffer.includes(0)) {
      throw new BadRequestException('文件不是可解析的文本文件');
    }
    return this.normalizeText(buffer.toString('utf8'), '文本文件内容为空');
  }
}
