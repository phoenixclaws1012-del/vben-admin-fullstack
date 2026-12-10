import type { AuthUser } from '../../common/current-user.decorator';

import { createHash } from 'node:crypto';

import {
  BadRequestException,
  Injectable,
  NotFoundException,
  PayloadTooLargeException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { firstInt, firstString } from '../../common/query.util';
import { SystemConfigService } from '../config/config.service';
import { FileListQueryDto } from './dto/file-list-query.dto';
import { FileStorageService } from './file-storage.service';
import { extractFileUrls, normalizeFileUrl } from './file-url.util';
import { FileEntity } from './file.entity';

/** 扩展名到 MIME 的映射，未知类型回退为二进制流 */
const MIME_BY_EXT: Record<string, string> = {
  csv: 'text/csv',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  gif: 'image/gif',
  jpeg: 'image/jpeg',
  jpg: 'image/jpeg',
  pdf: 'application/pdf',
  png: 'image/png',
  txt: 'text/plain',
  webp: 'image/webp',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  zip: 'application/zip',
};

/**
 * 文件管理服务。
 *
 * 上传前读取参数配置中的大小与类型限制；落盘成功后才写元信息，
 * 写库失败会回滚磁盘文件。删除受引用计数保护，临时文件可按天清理。
 */
@Injectable()
export class FilesService {
  constructor(
    @InjectRepository(FileEntity)
    private readonly repo: Repository<FileEntity>,
    private readonly storage: FileStorageService,
    private readonly config: SystemConfigService,
  ) {}

  /**
   * 调整引用计数，供业务模块绑定/解绑文件。
   *
   * @param id 文件 ID
   * @param delta 增量，+1 绑定、-1 解绑
   */
  async adjustReference(id: string, delta: number) {
    const file = await this.detail(id);
    file.refCount = Math.max(0, file.refCount + Number(delta || 0));
    return this.repo.save(file);
  }

  /**
   * 清理长期未被引用的临时文件。
   *
   * @param days 保留天数，默认 7 天
   * @param limit 单次最多清理数量，默认 500
   */
  async cleanup(days = 7, limit = 500) {
    const keepDays = Math.max(1, Number(days) || 7);
    const max = Math.min(2000, Math.max(1, Number(limit) || 500));
    const deadline = new Date(Date.now() - keepDays * 24 * 60 * 60 * 1000);

    const items = await this.repo
      .createQueryBuilder('file')
      .where('file.ref_count = 0')
      .andWhere('file.create_time < :deadline', { deadline })
      .orderBy('file.create_time', 'ASC')
      .take(max)
      .getMany();

    for (const item of items) {
      await this.repo.remove(item);
      await this.storage.remove(item.storageKey);
    }
    return { count: items.length };
  }

  /**
   * 文件详情；不存在时抛 404。
   *
   * @param id 文件 ID
   */
  async detail(id: string) {
    const file = await this.repo.findOne({ where: { id } });
    if (!file) throw new NotFoundException('文件不存在');
    return file;
  }

  /** 下载信息：绝对路径与下载文件名 */
  async downloadInfo(id: string) {
    const file = await this.detail(id);
    return {
      fileName: file.name,
      path: this.storage.resolve(file.storageKey),
    };
  }

  /**
   * 按对外访问地址找文件元信息。
   *
   * @param url `/uploads/...` 地址
   */
  async findByUrl(url: string) {
    return this.repo.findOne({ where: { url } });
  }

  /** 分页查询文件 */
  async list(query: FileListQueryDto) {
    const page = Math.max(1, firstInt(query.page, 1));
    const pageSize = Math.min(200, Math.max(1, firstInt(query.pageSize, 20)));
    const name = firstString(query.name)?.trim();
    const uploader = firstString(query.uploader)?.trim();
    const bizType = firstString(query.bizType)?.trim();

    const qb = this.repo.createQueryBuilder('file');
    if (name) qb.andWhere('file.name ILIKE :name', { name: `%${name}%` });
    if (uploader) {
      qb.andWhere('file.uploader_name ILIKE :uploader', {
        uploader: `%${uploader}%`,
      });
    }
    if (bizType) qb.andWhere('file.bizType = :bizType', { bizType });

    const [items, total] = await qb
      .orderBy('file.create_time', 'DESC')
      .addOrderBy('file.id', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return { items, total };
  }

  /**
   * 按 URL 释放一个引用。
   *
   * 头像等单引用业务用它替换旧文件：引用数为 1 时直接删除元信息与磁盘文件；
   * 大于 1 时只减计数，避免影响其他业务。未登记的历史文件返回 false。
   *
   * @param rawUrl 文件 URL
   */
  async releaseByUrl(rawUrl: string) {
    const url = normalizeFileUrl(rawUrl);
    if (!url) return false;
    const file = await this.repo.findOne({ where: { url } });
    if (!file) return false;
    if (file.refCount <= 1) {
      await this.repo.remove(file);
      await this.storage.remove(file.storageKey);
    } else {
      file.refCount -= 1;
      await this.repo.save(file);
    }
    return true;
  }

  /**
   * 删除文件；仍被业务引用时拒绝。
   *
   * @param id 文件 ID
   */
  async remove(id: string) {
    const file = await this.detail(id);
    if (file.refCount > 0) {
      throw new BadRequestException(
        `文件仍被 ${file.refCount} 处引用，请先解除引用`,
      );
    }
    await this.repo.remove(file);
    await this.storage.remove(file.storageKey);
    return null;
  }

  /**
   * 同步富文本内容中的图片引用。
   *
   * 只对新增/移除的地址做原子增减，重复保存同一内容不会重复计数；
   * 未登记的外部图片不影响任何行。
   *
   * @param before 修改前的内容
   * @param after 修改后的内容
   */
  async syncContentReferences(
    before: null | string | undefined,
    after: null | string | undefined,
  ) {
    const oldUrls = new Set(extractFileUrls(before));
    const newUrls = new Set(extractFileUrls(after));
    const added = [...newUrls].filter((url) => !oldUrls.has(url));
    const removed = [...oldUrls].filter((url) => !newUrls.has(url));
    if (removed.length > 0) await this.adjustUrlCounts(removed, -1);
    if (added.length > 0) await this.adjustUrlCounts(added, 1);
  }

  /**
   * 上传文件。
   *
   * @param file multer 解析出的文件
   * @param user 当前登录用户
   * @param bizType 业务类型
   */
  async upload(
    file: Express.Multer.File | undefined,
    user: AuthUser,
    bizType = 'common',
    options: { allowedExts?: string[]; maxSizeMb?: number } = {},
  ) {
    if (!file?.buffer?.length) {
      throw new BadRequestException('请选择要上传的文件');
    }

    const maxSizeMb =
      options.maxSizeMb ??
      (await this.config.getNumber('upload.maxSizeMb', 10));
    const maxBytes = Math.max(1, maxSizeMb) * 1024 * 1024;
    if (file.size > maxBytes) {
      throw new PayloadTooLargeException(`文件大小不能超过 ${maxSizeMb} MB`);
    }

    const name = this.normalizeName(file.originalname);
    const ext = this.extension(name);
    const allowed = options.allowedExts ?? (await this.allowedExtensions());
    if (!allowed.includes(ext)) {
      throw new BadRequestException(
        `不支持的文件类型，仅允许：${allowed.join('、')}`,
      );
    }

    const key = this.storage.buildKey(name);
    await this.storage.save(key, file.buffer);

    try {
      const saved = await this.repo.save(
        this.repo.create({
          bizType: bizType || 'common',
          hash: createHash('sha256').update(file.buffer).digest('hex'),
          mime: MIME_BY_EXT[ext] ?? file.mimetype ?? 'application/octet-stream',
          name,
          refCount: 0,
          size: file.size,
          storageKey: key,
          uploaderId: user?.id ?? null,
          uploaderName: user?.name || user?.username || null,
          url: this.storage.publicUrl(key),
        }),
      );
      return saved;
    } catch (error) {
      // 元信息写入失败时清掉孤儿文件
      await this.storage.remove(key);
      throw error;
    }
  }

  /**
   * 批量调整 URL 的引用计数。
   *
   * @param urls 站内文件路径
   * @param delta +1 绑定、-1 解绑
   */
  private async adjustUrlCounts(urls: string[], delta: number) {
    if (urls.length === 0) return;
    await this.repo
      .createQueryBuilder()
      .update(FileEntity)
      .set({
        refCount: () => `GREATEST(0, ref_count + ${delta > 0 ? 1 : -1})`,
      })
      .where('url IN (:...urls)', { urls })
      .execute();
  }

  /** 读取允许上传的扩展名列表 */
  private async allowedExtensions() {
    const raw = await this.config.getString(
      'upload.allowedTypes',
      'jpg,jpeg,png,webp,pdf',
    );
    return raw
      .split(',')
      .map((item) => item.trim().toLowerCase().replace(/^\./, ''))
      .filter(Boolean);
  }

  /** 取小写扩展名，不含点 */
  private extension(name: string) {
    const index = name.lastIndexOf('.');
    return index > 0 ? name.slice(index + 1).toLowerCase() : '';
  }

  /** 去掉路径与首尾空白，限制长度 */
  private normalizeName(name: string) {
    const base = (name || 'file').split(/[\\/]/).pop()?.trim() || 'file';
    return base.slice(0, 255);
  }
}
