import type { OnlineListResult, OnlineSession } from '@vben/contracts';

import type { SessionRecord } from '../auth/session.service';

import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';

import { formatDateTime } from '../../common/date.util';
import { firstInt, firstString } from '../../common/query.util';
import { SessionService } from '../auth/session.service';
import { DeptEntity } from '../depts/entities/dept.entity';
import { OnlineListQueryDto } from './dto/online-list-query.dto';

/**
 * 在线用户服务。
 *
 * 数据全部来自 Redis 会话，不落业务表；列表只做只读展示，写操作只有强制下线。
 */
@Injectable()
export class OnlineService {
  constructor(
    private readonly sessions: SessionService,
    @InjectRepository(DeptEntity)
    private readonly depts: Repository<DeptEntity>,
  ) {}

  /**
   * 强制下线单个会话。
   *
   * @param sid 会话 ID
   */
  async forceLogout(sid: string) {
    const session = await this.sessions.get(sid);
    if (!session) throw new NotFoundException('会话不存在或已下线');
    await this.sessions.revoke(sid);
    return { sid };
  }

  /**
   * 强制下线某个用户的全部会话。
   *
   * @param userId 用户 ID
   */
  async forceLogoutUser(userId: string) {
    await this.sessions.revokeUser(userId);
    return { userId };
  }

  /**
   * 分页查询在线会话。
   *
   * @param query 筛选条件
   */
  async list(query: OnlineListQueryDto): Promise<OnlineListResult> {
    const username = firstString(query?.username).toLowerCase();
    const ip = firstString(query?.ip);
    const deptId = firstString(query?.deptId);
    const start = parseTime(query?.startTime, 0);
    const end = parseTime(query?.endTime, Number.MAX_SAFE_INTEGER);
    const page = Math.max(1, firstInt(query?.page, 1));
    const pageSize = Math.min(200, Math.max(1, firstInt(query?.pageSize, 20)));

    const all = await this.sessions.list();
    const deptScope = await this.deptScope(deptId);
    // 空闲判定不依赖巡检：巡检未运行或已被停用时，列表仍然不能把闲置会话算作在线
    const idleMs = await this.sessions.idleTimeoutMs();
    const now = Date.now();
    const filtered = all.filter((item) => {
      if (idleMs > 0 && now - item.lastActiveAt > idleMs) return false;
      if (username && !item.username.toLowerCase().includes(username)) {
        return false;
      }
      if (ip && !item.ip.includes(ip)) return false;
      if (deptScope && !deptScope.has(item.deptId)) return false;
      return item.loginTime >= start && item.loginTime <= end;
    });

    const paged = filtered.slice((page - 1) * pageSize, page * pageSize);
    const deptNames = await this.deptNames(paged.map((item) => item.deptId));

    return {
      items: paged.map((item) => this.toView(item, deptNames)),
      total: filtered.length,
    };
  }

  /** 批量查询部门名称，缺失时返回空串 */
  private async deptNames(deptIds: string[]) {
    const ids = [...new Set(deptIds.filter(Boolean))];
    if (ids.length === 0) return new Map<string, string>();
    const rows = await this.depts.find({
      select: ['id', 'name'],
      where: { id: In(ids) },
    });
    return new Map(rows.map((row) => [row.id, row.name]));
  }

  /** 解析部门及其全部下级，空值表示不限制 */
  private async deptScope(deptId: string) {
    if (!deptId) return null;
    const rows = await this.depts.find({ select: ['id', 'pid'] });
    const children = new Map<string, string[]>();
    for (const row of rows) {
      if (!row.pid) continue;
      const list = children.get(row.pid) ?? [];
      list.push(row.id);
      children.set(row.pid, list);
    }
    const scope = new Set<string>();
    const queue = [deptId];
    while (queue.length > 0) {
      const current = queue.shift() as string;
      if (scope.has(current)) continue;
      scope.add(current);
      queue.push(...(children.get(current) ?? []));
    }
    return scope;
  }

  /** 会话快照转前端视图 */
  private toView(
    session: SessionRecord,
    deptNames: Map<string, string>,
  ): OnlineSession {
    return {
      browser: session.browser,
      deptId: session.deptId,
      deptName: deptNames.get(session.deptId) ?? '',
      ip: session.ip,
      lastActiveAt: formatDateTime(new Date(session.lastActiveAt)),
      loginTime: formatDateTime(new Date(session.loginTime)),
      name: session.name,
      os: session.os,
      sid: session.sid,
      userAgent: session.userAgent,
      userId: session.userId,
      username: session.username,
    };
  }
}

/**
 * 解析时间筛选，空值或非法值返回兜底值。
 *
 * @param value 原始时间字符串
 * @param fallback 兜底时间戳
 */
function parseTime(value: string | undefined, fallback: number): number {
  const text = firstString(value);
  if (!text) return fallback;
  const time = new Date(text.replace(' ', 'T')).getTime();
  return Number.isNaN(time) ? fallback : time;
}
