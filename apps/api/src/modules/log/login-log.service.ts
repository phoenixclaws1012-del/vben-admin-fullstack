import type { AuthUser } from '../../common/current-user.decorator';

import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { formatDateTime } from '../../common/date.util';
import { firstInt, firstString } from '../../common/query.util';
import { DataScopeService } from '../data-scope/data-scope.service';
import { LoginLogListQueryDto } from './dto/login-log-list-query.dto';
import { IpLocationService } from './ip-location.service';
import { LogService } from './log.service';
import { LoginLogEntity } from './login-log.entity';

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
    const lines = [header.join(',')];
    const qb = await this.buildQuery(query, operator);
    let exported = 0;
    if (qb) {
      const rows = await qb
        .orderBy('log.login_time', 'DESC')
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
          ]
            .map((value) => this.csvCell(value))
            .join(','),
        );
      }
    }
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
    return `\uFEFF${lines.join('\r\n')}\r\n`;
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
   * CSV 单元格转义，避免逗号、引号和换行破坏列结构。
   *
   * @param value 原始值
   */
  private csvCell(value: boolean | null | number | string | undefined): string {
    const text = value === null || value === undefined ? '' : String(value);
    return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  }

  /**
   * 从 User-Agent 中提取浏览器与操作系统，未知客户端保留“未知”。
   *
   * @param userAgent 原始 UA
   */
  private parseUserAgent(userAgent = '') {
    const ua = userAgent;
    let browser = '未知';
    if (/Edg\//.test(ua)) browser = 'Edge';
    else if (/OPR\//.test(ua)) browser = 'Opera';
    else if (/Firefox\//.test(ua)) browser = 'Firefox';
    else if (/Chrome\//.test(ua)) browser = 'Chrome';
    else if (/Safari\//.test(ua)) browser = 'Safari';
    else if (/curl\//i.test(ua)) browser = 'curl';

    let os = '未知';
    if (/Windows NT 10/.test(ua)) os = 'Windows 10/11';
    else if (/Windows NT/.test(ua)) os = 'Windows';
    else if (/Android/.test(ua)) os = 'Android';
    else if (/iPhone|iPad|iPod/.test(ua)) os = 'iOS';
    else if (/Mac OS X/.test(ua)) os = 'macOS';
    else if (/Linux/.test(ua)) os = 'Linux';

    return { browser, os };
  }
}
