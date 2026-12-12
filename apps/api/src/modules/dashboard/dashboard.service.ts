import type {
  DashboardDistributionItem,
  DashboardMine,
  DashboardOverview,
  DashboardRecentOperation,
  DashboardTrendPoint,
} from '@vben/contracts';

import type { AuthUser } from '../../common/current-user.decorator';
import type { ResolvedDataScope } from '../data-scope/data-scope.service';

import { createHash } from 'node:crypto';

import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';

import { formatDateTime } from '../../common/date.util';
import { RedisService } from '../../redis/redis.service';
import { SessionService } from '../auth/session.service';
import { DataScopeService } from '../data-scope/data-scope.service';
import { NoticeService } from '../notice/notice.service';
import { UserEntity } from '../users/entities/user.entity';

/** 概况缓存时长（秒）：首页允许一分钟的延迟 */
const OVERVIEW_TTL = 60;
/** 趋势展示天数 */
const TREND_DAYS = 14;
/** 分布统计回看天数 */
const DISTRIBUTION_DAYS = 30;
/** 最近操作展示条数 */
const RECENT_OPERATION_LIMIT = 8;
/** 最近登录展示条数 */
const RECENT_LOGIN_LIMIT = 6;
/** 工作台公告展示条数 */
const NOTICE_LIMIT = 5;

/** 数据范围过滤：null 表示可见全部，数组表示只统计这些账号 */
type UsernameScope = null | string[];

/**
 * 仪表盘服务。
 *
 * 指标全部来自 `sys_user`、`sys_login_log`、`sys_log` 与在线会话，
 * 不接收前端传参，避免被构造出任意统计口径。
 *
 * 统计口径：
 * - “今日”与按天分桶都使用当前用户时区，避免 UTC 跨天错位；
 * - 非全局数据范围的用户只能统计自己可见的账号，和列表页保持一致；
 * - 概况接口结果在 Redis 缓存 60 秒，个人工作台不缓存。
 */
@Injectable()
export class DashboardService {
  constructor(
    private readonly config: ConfigService,
    private readonly dataSource: DataSource,
    private readonly dataScope: DataScopeService,
    private readonly notices: NoticeService,
    private readonly redis: RedisService,
    private readonly sessions: SessionService,
    @InjectRepository(UserEntity)
    private readonly users: Repository<UserEntity>,
  ) {}

  /** 查询个人工作台数据 */
  async mine(user: AuthUser): Promise<DashboardMine> {
    const timeZone = await this.timeZoneOf(user.id);
    const username = user.username;
    const trendSql = this.trendSql('AND username = :username');
    const [loginRow, operationRow, recentLogins, trend, myNotices, sessions] =
      await Promise.all([
        this.rawQuery<{ failed: number; total: number }[]>(
          `SELECT
             COUNT(*)::int AS total,
             COUNT(*) FILTER (WHERE status = 0)::int AS failed
           FROM sys_login_log
           WHERE username = :username
             AND (login_time AT TIME ZONE :tz) >= date_trunc('day', now() AT TIME ZONE :tz)`,
          { tz: timeZone, username },
        ),
        this.rawQuery<{ total: number }[]>(
          `SELECT COUNT(*)::int AS total
           FROM sys_log
           WHERE username = :username
             AND (create_time AT TIME ZONE :tz) >= date_trunc('day', now() AT TIME ZONE :tz)`,
          { tz: timeZone, username },
        ),
        this.rawQuery<
          {
            browser: null | string;
            create_time: Date;
            id: string;
            ip: null | string;
            message: null | string;
            os: null | string;
            status: number;
          }[]
        >(
          `SELECT id, login_time AS create_time, ip, browser, os, status, message
           FROM sys_login_log
           WHERE username = :username
           ORDER BY login_time DESC
           LIMIT ${RECENT_LOGIN_LIMIT}`,
          { username },
        ),
        this.rawQuery<DashboardTrendPoint[]>(trendSql, {
          tz: timeZone,
          username,
        }),
        this.notices.myList(user, {
          onlyUnread: true,
          page: 1,
          pageSize: NOTICE_LIMIT,
        }),
        this.sessions.list(),
      ]);

    return {
      collectedAt: formatDateTime(new Date(), timeZone),
      kpi: {
        loginsToday: Number(loginRow[0]?.total ?? 0),
        operationsToday: Number(operationRow[0]?.total ?? 0),
        sessions: sessions.filter((item) => item.userId === user.id).length,
        unreadNotices: myNotices.unread,
      },
      notices: myNotices.items.map((item) => ({
        content: item.content,
        id: item.id,
        publishedAt: item.publishedAt,
        title: item.title,
        type: item.type,
      })),
      recentLogins: recentLogins.map((item) => ({
        browser: item.browser ?? '',
        id: item.id,
        ip: item.ip ?? '',
        loginTime: formatDateTime(item.create_time, timeZone),
        message: item.message ?? '',
        os: item.os ?? '',
        status: item.status,
      })),
      trend,
    };
  }

  /** 查询系统运营概况，按数据范围聚合 */
  async overview(user: AuthUser): Promise<DashboardOverview> {
    const timeZone = await this.timeZoneOf(user.id);
    const scope = await this.dataScope.resolve(user);
    const usernames = await this.visibleUsernames(scope);
    const cacheKey = `dashboard:overview:${this.scopeKey(scope, usernames)}`;

    const cached = await this.redis.getJson<DashboardOverview>(cacheKey);
    if (cached) return cached;

    const filter = this.usernameFilter(usernames);
    const params = { scopeUsernames: usernames ?? [], tz: timeZone };

    const [
      userRow,
      loginRow,
      operationRow,
      trend,
      browsers,
      modules,
      recentOperations,
      sessions,
    ] = await Promise.all([
      this.userStats(scope, timeZone),
      this.rawQuery<{ failed: number; total: number }[]>(
        `SELECT
           COUNT(*)::int AS total,
           COUNT(*) FILTER (WHERE status = 0)::int AS failed
         FROM sys_login_log
         WHERE (login_time AT TIME ZONE :tz) >= date_trunc('day', now() AT TIME ZONE :tz)
         ${filter}`,
        params,
      ),
      this.rawQuery<{ failed: number; total: number }[]>(
        `SELECT
           COUNT(*)::int AS total,
           COUNT(*) FILTER (WHERE status = 0)::int AS failed
         FROM sys_log
         WHERE (create_time AT TIME ZONE :tz) >= date_trunc('day', now() AT TIME ZONE :tz)
         ${filter}`,
        params,
      ),
      this.rawQuery<DashboardTrendPoint[]>(this.trendSql(filter), params),
      this.rawQuery<DashboardDistributionItem[]>(
        `SELECT COALESCE(NULLIF(browser, ''), '未知') AS name, COUNT(*)::int AS value
         FROM sys_login_log
         WHERE login_time >= now() - interval '${DISTRIBUTION_DAYS} days'
         ${filter}
         GROUP BY 1
         ORDER BY value DESC
         LIMIT 6`,
        params,
      ),
      this.rawQuery<DashboardDistributionItem[]>(
        `SELECT module AS name, COUNT(*)::int AS value
         FROM sys_log
         WHERE create_time >= now() - interval '${DISTRIBUTION_DAYS} days'
         ${filter}
         GROUP BY 1
         ORDER BY value DESC`,
        params,
      ),
      this.recentOperations(filter, timeZone, params),
      this.sessions.list(),
    ]);

    const visibleSessions =
      usernames === null
        ? sessions
        : sessions.filter((item) => usernames.includes(item.username));

    const overview: DashboardOverview = {
      collectedAt: formatDateTime(new Date(), timeZone),
      browsers,
      kpi: {
        failedLoginsToday: Number(loginRow[0]?.failed ?? 0),
        failedOperationsToday: Number(operationRow[0]?.failed ?? 0),
        loginsToday: Number(loginRow[0]?.total ?? 0),
        newUsersToday: userRow.newUsersToday,
        onlineSessions: visibleSessions.length,
        onlineUsers: new Set(visibleSessions.map((item) => item.userId)).size,
        operationsToday: Number(operationRow[0]?.total ?? 0),
        totalUsers: userRow.totalUsers,
      },
      modules,
      recentOperations,
      trend,
    };

    await this.redis.setJson(cacheKey, overview, OVERVIEW_TTL);
    return overview;
  }

  /**
   * 执行带命名参数的原始 SQL。
   *
   * `DataSource.query` 只接受位置参数数组，这里复用驱动的命名参数
   * 解析，把 `:name` 占位符转成 `$n`，聚合 SQL 写起来更直观。
   *
   * @param sql 带 `:name` 占位符的 SQL
   * @param params 参数对象
   */
  private async rawQuery<Row>(
    sql: string,
    params: Record<string, unknown>,
  ): Promise<Row> {
    const [statement, args] = this.dataSource.driver.escapeQueryWithParameters(
      sql,
      params,
      {},
    );
    return this.dataSource.query<Row>(statement, args);
  }

  /** 最近操作记录，按时间倒序 */
  private async recentOperations(
    filter: string,
    timeZone: string,
    params: Record<string, unknown>,
  ): Promise<DashboardRecentOperation[]> {
    const rows = await this.rawQuery<
      {
        action: string;
        create_time: Date;
        id: string;
        ip: null | string;
        module: string;
        name: null | string;
        status: number;
        username: null | string;
      }[]
    >(
      `SELECT id, username, name, module, action, ip, status, create_time
       FROM sys_log
       WHERE 1 = 1
       ${filter}
       ORDER BY create_time DESC, id ASC
       LIMIT ${RECENT_OPERATION_LIMIT}`,
      params,
    );
    return rows.map((row) => ({
      action: row.action,
      createTime: formatDateTime(row.create_time, timeZone),
      id: row.id,
      ip: row.ip ?? '',
      module: row.module,
      name: row.name ?? '',
      status: row.status,
      username: row.username ?? '',
    }));
  }

  /**
   * 概况缓存键。
   *
   * 部门范围可能很长，用可见账号集合的摘要作为后缀，避免键过长。
   *
   * @param scope 数据范围
   * @param usernames 可见账号集合
   */
  private scopeKey(scope: ResolvedDataScope, usernames: UsernameScope): string {
    if (scope.all || usernames === null) return 'all';
    if (scope.selfOnly) return `self:${scope.userId}`;
    const digest = createHash('sha1')
      .update([...usernames].toSorted((a, b) => a.localeCompare(b)).join('|'))
      .digest('hex')
      .slice(0, 12);
    return `dept:${digest}`;
  }

  /**
   * 获取当前用户时区，未设置或非法时回退到系统默认时区。
   *
   * @param userId 用户 ID
   */
  private async timeZoneOf(userId: string): Promise<string> {
    const fallback = String(this.config.get('APP_TIMEZONE', 'Asia/Shanghai'));
    const saved = await this.redis.get(`user:timezone:${userId}`);
    if (!saved) return fallback;
    try {
      // 构造即校验时区合法性，非法值会抛 RangeError
      const probe = new Intl.DateTimeFormat('en-CA', { timeZone: saved });
      return probe.resolvedOptions().timeZone ? saved : fallback;
    } catch {
      return fallback;
    }
  }

  /** 近 N 天登录与操作趋势，缺失日期补零 */
  private trendSql(filter: string): string {
    return `WITH days AS (
        SELECT generate_series(
          date_trunc('day', now() AT TIME ZONE :tz) - interval '${TREND_DAYS - 1} days',
          date_trunc('day', now() AT TIME ZONE :tz),
          interval '1 day'
        ) AS day
      )
      SELECT
        to_char(days.day, 'YYYY-MM-DD') AS date,
        COALESCE(logins.value, 0)::int AS logins,
        COALESCE(operations.value, 0)::int AS operations
      FROM days
      LEFT JOIN (
        SELECT date_trunc('day', login_time AT TIME ZONE :tz) AS day, COUNT(*)::int AS value
        FROM sys_login_log
        WHERE login_time >= now() - interval '${TREND_DAYS + 1} days'
        ${filter}
        GROUP BY 1
      ) AS logins ON logins.day = days.day
      LEFT JOIN (
        SELECT date_trunc('day', create_time AT TIME ZONE :tz) AS day, COUNT(*)::int AS value
        FROM sys_log
        WHERE create_time >= now() - interval '${TREND_DAYS + 1} days'
        ${filter}
        GROUP BY 1
      ) AS operations ON operations.day = days.day
      ORDER BY days.day`;
  }

  /** 账号维度的过滤片段；可见全部时不追加条件 */
  private usernameFilter(usernames: UsernameScope): string {
    return usernames === null ? '' : 'AND username = ANY(:scopeUsernames)';
  }

  /** 用户总数与今日新增，按数据范围过滤 */
  private async userStats(
    scope: ResolvedDataScope,
    timeZone: string,
  ): Promise<{ newUsersToday: number; totalUsers: number }> {
    const qb = this.users.createQueryBuilder('user');
    if (!this.dataScope.applyUserQuery(qb, 'user', scope)) {
      return { newUsersToday: 0, totalUsers: 0 };
    }
    const row = await qb
      .select('COUNT(*)', 'total')
      .addSelect(
        `COUNT(*) FILTER (
           WHERE user.create_time >=
             date_trunc('day', now() AT TIME ZONE :tz) AT TIME ZONE :tz
         )`,
        'today',
      )
      .setParameter('tz', timeZone)
      .getRawOne<{ today: string; total: string }>();
    return {
      newUsersToday: Number(row?.today ?? 0),
      totalUsers: Number(row?.total ?? 0),
    };
  }

  /**
   * 计算数据范围内可见的账号集合。
   *
   * 日志表只存用户名，先用用户表把部门范围翻译成账号集合，
   * 再统一套到日志与在线会话上。
   *
   * @param scope 数据范围
   */
  private async visibleUsernames(
    scope: ResolvedDataScope,
  ): Promise<UsernameScope> {
    if (scope.all) return null;
    if (scope.selfOnly) {
      const user = await this.users.findOne({
        select: ['username'],
        where: { id: scope.userId },
      });
      return user ? [user.username] : [];
    }
    if (scope.deptIds.length === 0) return [];
    const rows = await this.users
      .createQueryBuilder('user')
      .select('user.username', 'username')
      .where('(user.dept_id IN (:...scopeDeptIds) OR user.id = :scopeUserId)', {
        scopeDeptIds: scope.deptIds,
        scopeUserId: scope.userId,
      })
      .getRawMany<{ username: string }>();
    return rows.map((row) => row.username);
  }
}
