import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { cronMatches } from './cron.util';
import { JobEntity } from './job.entity';
import { JobService } from './job.service';

/** 调度检查间隔：20 秒，保证每分钟至少命中一次 */
const TICK_INTERVAL = 20_000;

/**
 * 单机定时任务调度器。
 *
 * 每 20 秒检查一次，按「年-月-日 时:分」去重，同一分钟只触发一轮；
 * 只处理启用状态的任务，处理器由 JobService 保证在白名单内。
 * 不引入分布式锁，多实例部署时请只在一个实例开启调度。
 */
@Injectable()
export class JobSchedulerService
  implements OnApplicationBootstrap, OnModuleDestroy
{
  /** 上一次触发到的分钟键 */
  private lastMinuteKey = '';

  private readonly logger = new Logger(JobSchedulerService.name);

  /** 是否正在执行，避免上一轮未结束又触发 */
  private running = false;

  /** 定时器句柄 */
  private timer?: NodeJS.Timeout;

  constructor(
    @InjectRepository(JobEntity)
    private readonly jobs: Repository<JobEntity>,
    private readonly jobService: JobService,
  ) {}

  /** 应用启动后开始轮询 */
  onApplicationBootstrap() {
    this.timer = setInterval(() => {
      void this.tick();
    }, TICK_INTERVAL);
    this.logger.log('Job scheduler started (single instance mode)');
  }

  /** 应用关闭时清理定时器 */
  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
  }

  /**
   * 执行一轮检查。
   *
   * 公开方法便于单测直接调用，不依赖真实定时器。
   *
   * @param now 当前时间，默认取系统时间
   */
  async tick(now = new Date()) {
    if (this.running) return;
    const minuteKey = [
      now.getFullYear(),
      now.getMonth() + 1,
      now.getDate(),
      now.getHours(),
      now.getMinutes(),
    ].join('-');
    if (minuteKey === this.lastMinuteKey) return;
    this.lastMinuteKey = minuteKey;

    this.running = true;
    try {
      const enabled = await this.jobs.find({ where: { status: 1 } });
      for (const job of enabled) {
        let matched = false;
        try {
          matched = cronMatches(job.cron, now);
        } catch (error) {
          this.logger.warn(
            `任务 ${job.name} 的 cron 不合法：${(error as Error).message}`,
          );
          continue;
        }
        if (!matched) continue;
        try {
          const result = await this.jobService.execute(job, 'cron');
          this.logger.log(`任务 ${job.name} 执行完成：${result.message}`);
        } catch (error) {
          this.logger.error(
            `任务 ${job.name} 执行失败：${(error as Error).message}`,
          );
        }
      }
    } finally {
      this.running = false;
    }
  }
}
