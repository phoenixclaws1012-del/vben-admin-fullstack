import type { AuthUser } from '../../common/current-user.decorator';

import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { firstInt, firstString } from '../../common/query.util';
import { DataScopeService } from '../data-scope/data-scope.service';
import { LoginLogListQueryDto } from './dto/login-log-list-query.dto';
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
   * 分页查询登录日志，按时间倒序，并应用数据权限。
   *
   * @param query 查询条件
   * @param operator 当前操作人
   */
  async list(query: LoginLogListQueryDto, operator: AuthUser) {
    const page = Math.max(1, firstInt(query.page, 1));
    const pageSize = Math.min(200, Math.max(1, firstInt(query.pageSize, 20)));
    const qb = this.repo.createQueryBuilder('log');
    const scope = await this.dataScope.resolve(operator);

    if (!scope.all) {
      if (scope.selfOnly) {
        qb.andWhere(
          '(log.user_id = :scopeUserId OR (log.user_id IS NULL AND log.username = :scopeUsername))',
          { scopeUserId: scope.userId, scopeUsername: operator.username },
        );
      } else if (scope.deptIds.length === 0) {
        return { items: [], total: 0 };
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

    qb.orderBy('log.login_time', 'DESC').addOrderBy('log.id', 'ASC');
    const [items, total] = await qb
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return { items, total };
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
