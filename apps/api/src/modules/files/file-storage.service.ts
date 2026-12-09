import { randomUUID } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import { dirname, extname, join, resolve, sep } from 'node:path';

import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

/**
 * 本地文件存储。
 *
 * 只负责文件本体的读写，元信息由 `FilesService` 维护。
 * 存储根目录通过 `UPLOAD_ROOT` 覆盖，默认 `<cwd>/uploads`；
 * 容器部署时应把该目录挂成持久卷，或替换为对象存储实现。
 */
@Injectable()
export class FileStorageService {
  /** 存储根目录的绝对路径 */
  get rootDir() {
    return this.root;
  }
  private readonly logger = new Logger(FileStorageService.name);

  private readonly root: string;

  constructor(config: ConfigService) {
    const configured = config.get<string>('UPLOAD_ROOT');
    this.root = resolve(configured || join(process.cwd(), 'uploads'));
  }

  /**
   * 生成存储键：按年月分目录，避免单目录文件过多。
   *
   * @param originalName 原始文件名，用于取扩展名
   */
  buildKey(originalName: string) {
    const ext = extname(originalName || '').toLowerCase();
    const now = new Date();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    return `${now.getFullYear()}/${month}/${randomUUID()}${ext}`;
  }

  /** 存储键对应的访问地址 */
  publicUrl(key: string) {
    return `/uploads/${key.split(sep).join('/')}`;
  }

  /**
   * 删除文件；文件不存在时忽略。
   *
   * @param key 存储键
   */
  async remove(key: string) {
    try {
      await unlink(this.resolve(key));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        this.logger.warn(`删除文件失败：${key} ${String(error)}`);
        throw error;
      }
    }
  }

  /**
   * 存储键转绝对路径，并阻止越权访问根目录之外的文件。
   *
   * @param key 存储键
   */
  resolve(key: string) {
    const path = resolve(this.root, key);
    if (path !== this.root && !path.startsWith(this.root + sep)) {
      throw new Error('非法的存储路径');
    }
    return path;
  }

  /**
   * 写入文件。
   *
   * @param key 存储键
   * @param buffer 文件内容
   */
  async save(key: string, buffer: Buffer) {
    const path = this.resolve(key);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, buffer);
    return path;
  }
}
