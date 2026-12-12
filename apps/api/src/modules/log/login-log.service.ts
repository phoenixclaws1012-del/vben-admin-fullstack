import type { AuthUser } from '../../common/current-user.decorator';
import type { CsvCell } from '../csv/csv-core';

import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { formatDateTime } from '../../common/date.util';
import { firstInt, firstString } from '../../common/query.util';
import { parseUserAgent } from '../../common/user-agent.util';
import { serializeCsvAsync } from '../csv/csv-engine';
import { DataScopeService } from '../data-scope/data-scope.service';
import { LoginLogListQueryDto } from './dto/login-log-list-query.dto';
import { LoginLogEntity } from './entities/login-log.entity';
import { IpLocationService } from './ip-location.service';
import { LogService } from './log.service';

/** 单次导出的最大行数 */
const EXPORT_MAX_ROWS = 5000;

/** 写入登录日志的参数 */
export interface LoginLogInput {
  ip?: string;
  message?: string;
  name?: null | string;
  status: 0 | 1;
  userAgent?: string;
  userId?: null | string;
  username?: null | string;
}

/**
 * 登录日志服务：记录登录成功/失败，并提供分页查询。
 */
@Injectable()
export class LoginLogService {
  private readonly logger = new Logger(LoginLogService.name);

  constructor(
    @InjectRepository(LoginLogEntity)
    private readonly repo: Repository<LoginLogEntity>,
    private readonly dataScope: DataScopeService,
    private readonly ipLocation: IpLocationService,
    private readonly logs: LogService,
  ) {}

  /** 清空全部登录日志，返回删除条数 */
  async clear() {
    const result = await this.repo
      .createQueryBuilder()
      .delete()
      .from(LoginLogEntity)
      .execute();
    return { deleted: result.affected ?? 0 };
  }

  /**
   * 分批导出登录日志，供流式写文件使用。
   *
   * 第一批带表头，后续批次只含数据行；最多 5000 条。IP 归属地按批解析，
   * 全部批次产出后才写操作日志。
   *
   * @param query 查询条件
   * @param operator 当前操作人
   * @param ip 请求来源 IP
   * @param batchSize 每批条数
   */
  async *exportBatches(
    query: LoginLogListQueryDto,
    operator: AuthUser,
    ip?: string,
    batchSize = 500,
  ): AsyncGenerator<CsvCell[][]> {
    const header = [
      '登录时间',
      '登录账号',
      '姓名',
      '状态',
      '结果说明',
      'IP',
      'IP 归属地',
      '浏览器',
      '操作系统',
      'User-Agent',
    ];
    const qb = await this.buildQuery(query, operator);
    const size = Math.max(1, Math.min(batchSize, EXPORT_MAX_ROWS));
    let exported = 0;
    let first = true;
    if (qb) {
      qb.orderBy('log.login_time', 'DESC').addOrderBy('log.id', 'ASC');
      let offset = 0;
      while (offset < EXPORT_MAX_ROWS) {
        const take = Math.min(size, EXPORT_MAX_ROWS - offset);
        const rows = await qb.clone().skip(offset).take(take).getMany();
        if (rows.length === 0) break;
        const location = await this.ipLocation.resolveMany(
          rows.map((row) => row.ip),
        );
        const data = rows.map((row) => [
          formatDateTime(row.loginTime),
          row.username,
          row.name,
          row.status === 1 ? '成功' : '失败',
          row.message,
          row.ip,
          location.get(row.ip ?? '') ?? '',
          row.browser,
          row.os,
          row.userAgent,
        ]);
        yield first ? [header, ...data] : data;
        first = false;
        exported += rows.length;
        offset += rows.length;
        if (rows.length < take) break;
      }
    }
    if (first) yield [header];
    await this.logs.record({
      action: 'export',
      httpStatus: 200,
      ip: ip ?? null,
      method: 'GET',
      module: 'log',
      name: operator?.name ?? null,
      params: { ...query, exported, type: 'login' },
      path: '/system/log/login/export',
      status: 1,
      username: operator?.username ?? null,
      userId: operator?.id ?? null,
    });
  }

  /**
   * 按当前筛选条件导出登录日志 CSV，最多 5000 条。
   *
   * @param query 查询条件
   * @param operator 当前操作人
   */
  async exportCsv(
    query: LoginLogListQueryDto,
    operator: AuthUser,
    ip?: string,
  ) {
    const rows: CsvCell[][] = [];
    for await (const batch of this.exportBatches(query, operator, ip)) {
      rows.push(...batch);
    }
    return serializeCsvAsync(rows);
  }

  /**
   * 分页查询登录日志，按时间倒序，并应用数据权限。
   *
   * @param query 查询条件
   * @param operator 当前操作人
   */
  async list(query: LoginLogListQueryDto, operator: AuthUser) {
    const page = Math.max(1, firstInt(query.page, 1));
    const pageSize = Math.min(200, Math.max(1, firstInt(query.pageSize, 20)));
    const qb = await this.buildQuery(query, operator);
    if (!qb) return { items: [], total: 0 };

    qb.orderBy('log.login_time', 'DESC').addOrderBy('log.id', 'ASC');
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

  /**
   * 记录一条登录日志，失败不影响登录流程。
   *
   * @param input 登录信息
   */
  async record(input: LoginLogInput): Promise<void> {
    try {
      const device = this.parseUserAgent(input.userAgent);
      await this.repo.insert({
        username: input.username || null,
        userId: input.userId || null,
        name: input.name || null,
        status: input.status,
        message:
          input.message || (input.status === 1 ? '登录成功' : '登录失败'),
        ip: input.ip || null,
        userAgent: input.userAgent?.slice(0, 500) || null,
        browser: device.browser,
        os: device.os,
      });
    } catch (error) {
      this.logger.warn(
        `写入登录日志失败: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  /**
   * 构造登录日志查询，列表与导出共用同一套筛选和数据权限。
   *
   * 返回 null 表示当前数据范围内没有任何可见日志。
   *
   * @param query 查询条件
   * @param operator 当前操作人
   */
  private async buildQuery(query: LoginLogListQueryDto, operator: AuthUser) {
    const qb = this.repo.createQueryBuilder('log');
    const scope = await this.dataScope.resolve(operator);

    if (!scope.all) {
      if (scope.selfOnly) {
        qb.andWhere(
          '(log.user_id = :scopeUserId OR (log.user_id IS NULL AND log.username = :scopeUsername))',
          { scopeUserId: scope.userId, scopeUsername: operator.username },
        );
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
    const ip = firstString(query.ip);
    if (ip) qb.andWhere('log.ip ILIKE :ip', { ip: `%${ip}%` });
    const status = firstString(query.status);
    if (['0', '1'].includes(status)) {
      qb.andWhere('log.status = :status', { status: Number(status) });
    }
    const startTime = firstString(query.startTime);
    if (startTime) qb.andWhere('log.login_time >= :startTime', { startTime });
    let endTime = firstString(query.endTime);
    if (/^\d{4}-\d{2}-\d{2}$/.test(endTime)) {
      endTime = `${endTime} 23:59:59.999`;
    }
    if (endTime) qb.andWhere('log.login_time <= :endTime', { endTime });

    return qb;
  }

  /**
   * 从 User-Agent 中提取浏览器与操作系统，未知客户端保留“未知”。
   *
   * @param userAgent 原始 UA
   */
  private parseUserAgent(userAgent = '') {
    return parseUserAgent(userAgent);
  }
}
