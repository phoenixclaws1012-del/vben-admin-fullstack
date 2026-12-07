import type { AuthUser } from '../../common/current-user.decorator';

import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { formatDateTime } from '../../common/date.util';
import { firstInt, firstString } from '../../common/query.util';
import { DataScopeService } from '../data-scope/data-scope.service';
import { LogListQueryDto } from './dto/log-list-query.dto';
import { IpLocationService } from './ip-location.service';
import { LogEntity } from './log.entity';

/**
 * 操作日志服务：写入、分页查询与清空。
 */
@Injectable()
export class LogService implements OnApplicationBootstrap, OnModuleDestroy {
  private cleanupTimer?: NodeJS.Timeout;
  private readonly logger = new Logger(LogService.name);

  constructor(
    @InjectRepository(LogEntity)
    private readonly repo: Repository<LogEntity>,
    private readonly config: ConfigService,
    private readonly dataScope: DataScopeService,
    private readonly ipLocation: IpLocationService,
  ) {}

  /**
   * 删除超过保留期的操作日志。
   *
   * @param retentionDays 保留天数，小于等于 0 时不清理
   */
  async cleanupExpired(retentionDays = 180) {
    if (!Number.isFinite(retentionDays) || retentionDays <= 0) {
      return { deleted: 0 };
    }
    const cutoff = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000);
    const result = await this.repo
      .createQueryBuilder()
      .delete()
      .from(LogEntity)
      .where('create_time < :cutoff', { cutoff })
      .execute();
    const deleted = result.affected ?? 0;
    if (deleted > 0) {
      this.logger.log(`已清理 ${deleted} 条超过 ${retentionDays} 天的操作日志`);
    }
    return { deleted };
  }

  /** 清空全部操作日志，返回删除条数 */
  async clear() {
    const result = await this.repo
      .createQueryBuilder()
      .delete()
      .from(LogEntity)
      .execute();
    return { deleted: result.affected ?? 0 };
  }

  /**
   * 按当前筛选条件导出操作日志 CSV，最多 5000 条。
   *
   * @param query 查询条件
   * @param operator 当前操作人
   */
  async exportCsv(query: LogListQueryDto, operator?: AuthUser, ip?: string) {
    const header = [
      '操作时间',
      '操作账号',
      '姓名',
      '模块',
      '动作',
      '请求方法',
      '请求路径',
      'IP',
      'IP 归属地',
      '状态',
      'HTTP 状态',
      '耗时(ms)',
      '目标ID',
      '错误信息',
      '请求参数',
    ];
    const lines = [header.join(',')];
    const qb = await this.buildQuery(query, operator);
    let exported = 0;
    if (qb) {
      const rows = await qb
        .orderBy('log.create_time', 'DESC')
        .addOrderBy('log.id', 'ASC')
        .take(5000)
        .getMany();
      exported = rows.length;
      const location = await this.ipLocation.resolveMany(
        rows.map((row) => row.ip),
      );
      for (const row of rows) {
        lines.push(
          [
            formatDateTime(row.createTime),
            row.username,
            row.name,
            row.module,
            row.action,
            row.method,
            row.path,
            row.ip,
            location.get(row.ip ?? '') ?? '',
            row.status === 1 ? '成功' : '失败',
            row.httpStatus,
            row.durationMs,
            (row.targetIds ?? []).join(' '),
            row.errorMessage,
            row.params ? JSON.stringify(row.params) : '',
          ]
            .map((value) => this.csvCell(value))
            .join(','),
        );
      }
    }
    await this.record({
      action: 'export',
      httpStatus: 200,
      ip: ip ?? null,
      method: 'GET',
      module: 'log',
      name: operator?.name ?? null,
      params: { ...query, exported, type: 'operation' },
      path: '/system/log/export',
      status: 1,
      username: operator?.username ?? null,
      userId: operator?.id ?? null,
    });
    return `\uFEFF${lines.join('\r\n')}\r\n`;
  }

  /**
   * 分页查询操作日志，按时间倒序。
   *
   * @param query 查询条件
   */
  async list(query: LogListQueryDto, operator?: AuthUser) {
    const page = Math.max(1, firstInt(query.page, 1));
    const pageSize = Math.min(200, Math.max(1, firstInt(query.pageSize, 20)));
    const qb = await this.buildQuery(query, operator);
    if (!qb) return { items: [], total: 0 };

    qb.orderBy('log.create_time', 'DESC').addOrderBy('log.id', 'ASC');
    const [items, total] = await qb
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();

    const location = await this.ipLocation.resolveMany(
      items.map((item) => item.ip),
    );
    return {
      items: items.map((item) => ({
        ...item,
        ipLocation: location.get(item.ip ?? '') ?? '',
      })),
      total,
    };
  }

  /** 应用启动后按配置定时清理过期日志 */
  onApplicationBootstrap() {
    const retentionDays = Number(this.config.get('LOG_RETENTION_DAYS', 180));
    if (!Number.isFinite(retentionDays) || retentionDays <= 0) return;

    // 启动后延迟 30 秒执行，避免和种子数据、健康检查抢占启动资源
    setTimeout(() => {
      void this.cleanupExpired(retentionDays);
    }, 30_000).unref?.();

    this.cleanupTimer = setInterval(
      () => void this.cleanupExpired(retentionDays),
      24 * 60 * 60 * 1000,
    );
    this.cleanupTimer.unref?.();
  }

  /** 应用关闭时清理定时器 */
  onModuleDestroy() {
    if (this.cleanupTimer) clearInterval(this.cleanupTimer);
  }

  /**
   * 写入一条操作日志。
   *
   * 日志写入失败不应影响业务请求，因此这里吞掉异常并记录告警。
   *
   * @param data 日志内容
   */
  async record(data: Partial<LogEntity>): Promise<void> {
    try {
      await this.repo.insert(data);
    } catch (error) {
      this.logger.warn(
        `写入操作日志失败: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  /**
   * 构造操作日志查询，列表与导出共用同一套筛选和数据权限。
   *
   * 返回 null 表示当前数据范围内没有任何可见日志。
   *
   * @param query 查询条件
   * @param operator 当前操作人
   */
  private async buildQuery(query: LogListQueryDto, operator?: AuthUser) {
    const qb = this.repo.createQueryBuilder('log');
    const scope = operator
      ? await this.dataScope.resolve(operator)
      : { all: true, deptIds: [], selfOnly: false, userId: '' };
    if (!scope.all) {
      if (scope.selfOnly) {
        qb.andWhere('log.user_id = :scopeUserId', {
          scopeUserId: scope.userId,
        });
      } else if (scope.deptIds.length === 0) {
        return null;
      } else {
        qb.andWhere(
          `(log.user_id IN (SELECT id FROM sys_user WHERE dept_id IN (:...scopeDeptIds)) OR log.user_id = :scopeUserId)`,
          { scopeDeptIds: scope.deptIds, scopeUserId: scope.userId },
        );
      }
    }

    const username = firstString(query.username);
    if (username) {
      qb.andWhere('log.username ILIKE :username', {
        username: `%${username}%`,
      });
    }
    const module = firstString(query.module);
    if (module) qb.andWhere('log.module = :module', { module });
    const action = firstString(query.action);
    if (action) qb.andWhere('log.action = :action', { action });
    const targetUserId = firstString(query.targetUserId);
    if (targetUserId) {
      qb.andWhere('log.target_ids @> CAST(:targetIds AS jsonb)', {
        targetIds: JSON.stringify([targetUserId]),
      });
    }
    const status = firstString(query.status);
    if (['0', '1'].includes(status)) {
      qb.andWhere('log.status = :status', { status: Number(status) });
    }
    const startTime = firstString(query.startTime);
    if (startTime) qb.andWhere('log.create_time >= :startTime', { startTime });
    let endTime = firstString(query.endTime);
    // 前端日期选择器只提交 yyyy-MM-dd，补到当天末尾，避免漏掉当天日志
    if (/^\d{4}-\d{2}-\d{2}$/.test(endTime)) {
      endTime = `${endTime} 23:59:59.999`;
    }
    if (endTime) qb.andWhere('log.create_time <= :endTime', { endTime });

    return qb;
  }

  /**
   * CSV 单元格转义，避免逗号、引号和换行破坏列结构。
   *
   * @param value 原始值
   */
  private csvCell(value: boolean | null | number | string | undefined): string {
    const text = value === null || value === undefined ? '' : String(value);
    return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  }
}
