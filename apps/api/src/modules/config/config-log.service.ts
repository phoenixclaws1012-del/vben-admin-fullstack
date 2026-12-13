import type { ConfigLogAction, ConfigLogItem } from '@vben/contracts';

import type { AuthUser } from '../../common/current-user.decorator';

import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { formatDateTime } from '../../common/date.util';
import { firstInt } from '../../common/query.util';
import { maskLogValue } from './config-value';
import { ConfigLogEntity } from './entities/config-log.entity';
import { ConfigEntity } from './entities/config.entity';

/**
 * 参数变更记录：写入时打码，查询时分页。
 */
@Injectable()
export class ConfigLogService {
  constructor(
    @InjectRepository(ConfigEntity)
    private readonly repo: Repository<ConfigEntity>,
    @InjectRepository(ConfigLogEntity)
    private readonly logsRepo: Repository<ConfigLogEntity>,
  ) {}

  /**
   * 分页查询参数变更记录。
   *
   * @param configId 参数 ID
   * @param page 页码
   * @param pageSize 每页条数
   */
  async list(configId: string, page = 1, pageSize = 20) {
    const exists = await this.repo.findOne({ where: { id: configId } });
    if (!exists) throw new NotFoundException('参数不存在');
    const current = Math.max(1, firstInt(page, 1));
    const size = Math.min(100, Math.max(1, firstInt(pageSize, 20)));
    const [rows, total] = await this.logsRepo.findAndCount({
      order: { createTime: 'DESC' },
      skip: (current - 1) * size,
      take: size,
      where: { configId },
    });
    return { items: rows.map((row) => this.toItem(row)), total };
  }

  /**
   * 写变更记录；敏感值打码，不落明文。
   */
  async write(
    config: ConfigEntity,
    action: ConfigLogAction,
    oldValue: null | string,
    newValue: null | string,
    operator?: AuthUser,
    ip?: string,
  ) {
    await this.logsRepo.save(
      this.logsRepo.create({
        action,
        configId: config.id,
        configKey: config.configKey,
        ip: ip ?? null,
        newValue: maskLogValue(newValue, config.isSecret),
        oldValue: maskLogValue(oldValue, config.isSecret),
        operatorId: operator?.id ?? null,
        operatorName: operator?.name ?? operator?.username ?? null,
      }),
    );
  }

  private toItem(row: ConfigLogEntity): ConfigLogItem {
    return {
      action: row.action as ConfigLogAction,
      configId: row.configId,
      configKey: row.configKey,
      createTime: formatDateTime(row.createTime),
      id: row.id,
      ip: row.ip,
      newValue: row.newValue,
      oldValue: row.oldValue,
      operatorName: row.operatorName,
    };
  }
}
