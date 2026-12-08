import type { JobHandlerItem } from '@vben/contracts';

import { Injectable, Logger } from '@nestjs/common';

import { RedisService } from '../../redis/redis.service';
import { SessionService } from '../auth/session.service';

/** 处理器定义 */
interface JobHandler {
  /** 展示名 */
  label: string;
  /** 说明 */
  description: string;
  /** 执行逻辑，返回执行摘要 */
  run: () => Promise<string>;
}

/** 单次清理的键数量上限 */
const CLEAN_LIMIT = 10_000;

/**
 * 定时任务处理器白名单。
 *
 * 只登记与运维相关的三个安全动作，任务表中的 handler 必须命中这里；
 * 不允许通过配置执行任意代码或 shell。
 */
@Injectable()
export class JobHandlersService {
  /** 处理器注册表 */
  private readonly handlers: Record<string, JobHandler>;

  private readonly logger = new Logger(JobHandlersService.name);

  constructor(
    private readonly redis: RedisService,
    private readonly sessions: SessionService,
  ) {
    this.handlers = {
      loginFailClear: {
        description: '清理 Redis 中的登录失败计数，通常每天执行一次',
        label: '清理登录失败计数',
        run: async () => {
          const keys = await this.redis.scanKeys(
            'auth:login:fail:*',
            CLEAN_LIMIT,
          );
          if (keys.length > 0) await this.redis.unlink(...keys);
          return `清理 ${keys.length} 个登录失败计数`;
        },
      },
      menuCacheRefresh: {
        description: '删除菜单缓存，下次请求时重新生成',
        label: '刷新菜单缓存',
        run: async () => {
          const keys = await this.redis.scanKeys('cache:menu:*', CLEAN_LIMIT);
          if (keys.length > 0) await this.redis.unlink(...keys);
          return `清理 ${keys.length} 个菜单缓存键`;
        },
      },
      sessionCleanup: {
        description: '下线超过空闲超时的会话，释放 Redis 会话记录',
        label: '清理空闲会话',
        run: async () => {
          const sessions = await this.sessions.list(2000);
          let removed = 0;
          for (const session of sessions) {
            if (await this.sessions.isIdleExpired(session)) {
              await this.sessions.revoke(session.sid);
              removed += 1;
            }
          }
          return `清理 ${removed} 个空闲会话`;
        },
      },
    };
  }

  /**
   * 判断处理器是否存在。
   *
   * @param key 处理器标识
   */
  has(key: string): boolean {
    return Boolean(this.handlers[key]);
  }

  /**
   * 处理器展示名，未知时回落为原始标识。
   *
   * @param key 处理器标识
   */
  label(key: string): string {
    return this.handlers[key]?.label ?? key;
  }

  /**
   * 白名单处理器列表，供前端下拉选择。
   */
  list(): JobHandlerItem[] {
    return Object.entries(this.handlers).map(([key, handler]) => ({
      description: handler.description,
      key,
      label: handler.label,
    }));
  }

  /**
   * 执行处理器。
   *
   * @param key 处理器标识
   */
  async run(key: string): Promise<string> {
    const handler = this.handlers[key];
    if (!handler) throw new Error(`未知的任务处理器：${key}`);
    this.logger.log(`运行任务处理器 ${key}`);
    return handler.run();
  }
}
