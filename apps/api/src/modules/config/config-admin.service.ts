import type { AuthUser } from '../../common/current-user.decorator';
import type { CreateConfigDto } from './dto/create-config.dto';
import type { UpdateConfigDto } from './dto/update-config.dto';

import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { formatDateTime } from '../../common/date.util';
import { firstInt, firstString } from '../../common/query.util';
import { ConfigCacheService } from './config-cache.service';
import { encryptSecret } from './config-crypto.util';
import { ConfigLogService } from './config-log.service';
import { decryptValue, normalizeValue } from './config-value';
import { SystemConfigService } from './config.service';
import { ConfigListQueryDto } from './dto/config-list-query.dto';
import { ConfigEntity } from './entities/config.entity';

/**
 * 参数维护：创建、更新、删除、列表与敏感值查看。
 *
 * 写入统一走这里：校验 → 落库 → 记变更 → 失效缓存。
 */
@Injectable()
export class ConfigAdminService {
  constructor(
    @InjectRepository(ConfigEntity)
    private readonly repo: Repository<ConfigEntity>,
    private readonly cache: ConfigCacheService,
    private readonly logs: ConfigLogService,
    private readonly config: SystemConfigService,
  ) {}

  /**
   * 创建参数。
   *
   * @param body 参数信息
   * @param operator 操作人
   * @param ip 操作 IP
   */
  async create(body: CreateConfigDto, operator?: AuthUser, ip?: string) {
    const configKey = String(body.configKey).trim();
    if (await this.repo.findOne({ where: { configKey } })) {
      throw new BadRequestException('配置键已存在');
    }
    const valueType = body.valueType;
    const isSecret = valueType === 'secret';
    const rawValue = body.configValue ?? '';
    const plainValue = await normalizeValue(valueType, rawValue, body.options, {
      allowEmpty: !isSecret,
      validateSecret: (value) => this.config.assertPasswordStrength(value),
    });

    const entity = this.repo.create({
      category: body.category ?? 'basic',
      configKey,
      configValue: isSecret ? encryptSecret(plainValue) : plainValue,
      isBuiltin: false,
      isEncrypted: isSecret,
      isPublic: body.isPublic ?? false,
      isSecret,
      options: body.options ?? null,
      remark: body.remark ?? null,
      sort: body.sort ?? 0,
      updatedBy: operator?.name ?? operator?.username ?? null,
      valueType,
    });
    const saved = await this.repo.save(entity);
    await this.logs.write(saved, 'create', null, plainValue, operator, ip);
    await this.cache.invalidate();
    return this.toItem(saved);
  }

  /**
   * 分页查询参数。
   *
   * @param query 查询条件
   */
  async list(query: ConfigListQueryDto) {
    const page = Math.max(1, firstInt(query?.page, 1));
    const pageSize = Math.min(200, Math.max(1, firstInt(query?.pageSize, 20)));
    const category = firstString(query?.category);
    const keyword = firstString(query?.keyword);

    const qb = this.repo.createQueryBuilder('config');
    if (category) {
      qb.andWhere('config.category = :category', { category });
    }
    if (keyword) {
      qb.andWhere(
        '(config.config_key ILIKE :keyword OR config.remark ILIKE :keyword)',
        { keyword: `%${keyword}%` },
      );
    }
    qb.orderBy('config.category', 'ASC')
      .addOrderBy('config.sort', 'ASC')
      .addOrderBy('config.config_key', 'ASC')
      .skip((page - 1) * pageSize)
      .take(pageSize);

    const [rows, total] = await qb.getManyAndCount();
    return { items: rows.map((row) => this.toItem(row)), total };
  }

  /**
   * 删除参数；内置项禁止删除。
   *
   * @param id 参数 ID
   * @param operator 操作人
   * @param ip 操作 IP
   */
  async remove(id: string, operator?: AuthUser, ip?: string) {
    const entity = await this.repo.findOne({ where: { id } });
    if (!entity) throw new NotFoundException('参数不存在');
    if (entity.isBuiltin) throw new BadRequestException('内置参数不允许删除');
    await this.logs.write(
      entity,
      'delete',
      decryptValue(entity),
      null,
      operator,
      ip,
    );
    await this.repo.remove(entity);
    await this.cache.invalidate();
    return { id };
  }

  /**
   * 查看敏感值明文，仅超管接口调用。
   *
   * @param id 参数 ID
   */
  async revealSecret(id: string) {
    const entity = await this.repo.findOne({ where: { id } });
    if (!entity) throw new NotFoundException('参数不存在');
    if (!entity.isSecret) throw new BadRequestException('该参数不是敏感值');
    return { configValue: decryptValue(entity) };
  }

  /**
   * 更新参数；内置项只允许改值、备注、排序与公开性。
   *
   * @param id 参数 ID
   * @param body 更新内容
   * @param operator 操作人
   * @param ip 操作 IP
   */
  async update(
    id: string,
    body: UpdateConfigDto,
    operator?: AuthUser,
    ip?: string,
  ) {
    const entity = await this.repo.findOne({ where: { id } });
    if (!entity) throw new NotFoundException('参数不存在');
    const oldValue = decryptValue(entity);

    if (body.category !== undefined) entity.category = body.category;
    if (body.isPublic !== undefined) entity.isPublic = body.isPublic;
    if (body.options !== undefined) entity.options = body.options;
    if (body.remark !== undefined) entity.remark = body.remark || null;
    if (body.sort !== undefined) entity.sort = body.sort;

    if (body.configValue !== undefined) {
      // 敏感值留空表示不修改，避免前端拿不到明文时把值清空
      const keepSecret = entity.isSecret && body.configValue === '';
      if (!keepSecret) {
        const plain = await normalizeValue(
          entity.valueType,
          body.configValue,
          entity.options,
          {
            allowEmpty: !entity.isSecret,
            validateSecret: (value) =>
              this.config.assertPasswordStrength(value),
          },
        );
        entity.configValue = entity.isSecret ? encryptSecret(plain) : plain;
        entity.isEncrypted = entity.isSecret;
      }
    }

    entity.updatedBy = operator?.name ?? operator?.username ?? null;
    const saved = await this.repo.save(entity);
    await this.logs.write(
      saved,
      'update',
      oldValue,
      decryptValue(saved),
      operator,
      ip,
    );
    await this.cache.invalidate();
    return this.toItem(saved);
  }

  /** 列表项：敏感值打码，但保留 hasValue 供前端显示「已设置」 */
  private toItem(row: ConfigEntity) {
    return {
      category: row.category,
      configKey: row.configKey,
      configValue: row.isSecret ? '' : (row.configValue ?? ''),
      hasValue: !!row.configValue,
      id: row.id,
      isBuiltin: row.isBuiltin,
      isPublic: row.isPublic,
      isSecret: row.isSecret,
      options: row.options,
      remark: row.remark,
      sort: row.sort,
      updateTime: formatDateTime(row.updateTime),
      updatedBy: row.updatedBy,
      valueType: row.valueType,
    };
  }
}
