import type { JobItem, JobListResult, JobLogItem } from '@vben/contracts';

import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ILike, Repository } from 'typeorm';

import { formatDateTime } from '../../common/date.util';
import { firstInt, firstString } from '../../common/query.util';
import { validateCron } from './cron.util';
import { CreateJobDto } from './dto/create-job.dto';
import { JobListQueryDto } from './dto/job-list-query.dto';
import { JobLogListQueryDto } from './dto/job-log-list-query.dto';
import { UpdateJobDto } from './dto/update-job.dto';
import { JobLogEntity } from './entities/job-log.entity';
import { JobEntity } from './entities/job.entity';
import { JobHandlersService } from './job-handlers.service';
import { JobLockService } from './job-lock.service';

/** 管理列表每页上限 */
const MAX_PAGE_SIZE = 200;

/**
 * 定时任务服务。
 *
 * 负责任务配置、启停、立即执行与执行记录；调度由 JobSchedulerService
 * 每分钟检查一次，处理器只能来自 JobHandlersService 的白名单。
 */
@Injectable()
export class JobService {
  constructor(
    @InjectRepository(JobEntity)
    private readonly jobs: Repository<JobEntity>,
    @InjectRepository(JobLogEntity)
    private readonly logs: Repository<JobLogEntity>,
    private readonly handlers: JobHandlersService,
    private readonly locks: JobLockService,
  ) {}

  /**
   * 创建任务。
   *
   * @param dto 创建入参
   */
  async create(dto: CreateJobDto) {
    this.assertHandler(dto.handler);
    this.assertCron(dto.cron);
    const entity = this.jobs.create({
      cron: dto.cron.trim(),
      handler: dto.handler,
      name: dto.name.trim(),
      remark: dto.remark ?? null,
      retryInterval: dto.retryInterval ?? 60,
      retryTimes: dto.retryTimes ?? 0,
      status: dto.status ?? 0,
    });
    const saved = await this.jobs.save(entity);
    return { id: saved.id };
  }

  /**
   * 执行任务并记录结果。
   *
   * 先抢 Redis 执行锁，避免多实例并发；调度触发失败按任务配置重试，
   * 每次尝试单独落一条执行记录，最终结果回写任务；手动执行只跑一次。
   *
   * @param job 任务实体
   * @param trigger 触发方式
   */
  async execute(job: JobEntity, trigger: 'cron' | 'manual') {
    const lock = await this.locks.acquire(job.id);
    if (!lock) {
      if (trigger === 'manual') {
        throw new ConflictException('任务正在执行，请稍后重试');
      }
      return {
        attempts: 0,
        durationMs: 0,
        message: '任务正在其他实例执行，本轮跳过',
        skipped: true,
        status: 1,
      };
    }

    const stopRenewal = this.locks.startRenewal(lock);
    const startedAt = Date.now();
    let status: number;
    let message: string;
    let attempt = 0;
    try {
      // 手动执行保持单次，避免长重试占住请求；重试只用于调度触发
      const maxAttempts =
        trigger === 'manual' ? 1 : Math.max(1, (job.retryTimes ?? 0) + 1);
      do {
        attempt += 1;
        const attemptStartedAt = Date.now();
        try {
          message = await this.handlers.run(job.handler);
          status = 1;
        } catch (error) {
          status = 0;
          message = error instanceof Error ? error.message : String(error);
        }
        await this.logs.insert({
          attempt,
          durationMs: Date.now() - attemptStartedAt,
          handler: job.handler,
          jobId: job.id,
          jobName: job.name,
          message: message.slice(0, 500),
          status,
          trigger,
          workerId: this.locks.workerId,
        });
        if (status === 1) break;
        if (attempt < maxAttempts) {
          await sleep((job.retryInterval ?? 60) * 1000);
        }
      } while (attempt < maxAttempts);
      job.lastMessage = message.slice(0, 500);
      job.lastRunAt = new Date();
      job.lastStatus = status;
      await this.jobs.save(job);
      return {
        attempts: attempt,
        durationMs: Date.now() - startedAt,
        message,
        status,
      };
    } finally {
      stopRenewal();
      await this.locks.release(lock);
    }
  }

  /**
   * 分页查询任务。
   *
   * @param query 查询条件
   */
  async list(query: JobListQueryDto): Promise<JobListResult> {
    const page = Math.max(1, firstInt(query?.page, 1));
    const pageSize = Math.min(
      MAX_PAGE_SIZE,
      Math.max(1, firstInt(query?.pageSize, 20)),
    );
    const where: Record<string, any> = {};
    const name = firstString(query?.name);
    const handler = firstString(query?.handler);
    if (name) where.name = ILike(`%${name}%`);
    if (handler) where.handler = handler;
    if (query?.status !== undefined) where.status = Number(query.status);

    const [rows, total] = await this.jobs.findAndCount({
      order: { createTime: 'DESC' },
      skip: (page - 1) * pageSize,
      take: pageSize,
      where,
    });
    return { items: rows.map((row) => this.toItem(row)), total };
  }

  /**
   * 分页查询执行记录。
   *
   * @param query 查询条件
   */
  async logList(query: JobLogListQueryDto) {
    const page = Math.max(1, firstInt(query?.page, 1));
    const pageSize = Math.min(
      MAX_PAGE_SIZE,
      Math.max(1, firstInt(query?.pageSize, 20)),
    );
    const where: Record<string, any> = {};
    const jobId = firstString(query?.jobId);
    if (jobId) where.jobId = jobId;
    if (query?.status !== undefined) where.status = Number(query.status);

    const [rows, total] = await this.logs.findAndCount({
      order: { createTime: 'DESC' },
      skip: (page - 1) * pageSize,
      take: pageSize,
      where,
    });
    return { items: rows.map((row) => this.toLogItem(row)), total };
  }

  /**
   * 删除任务及其执行记录。
   *
   * @param id 任务 ID
   */
  async remove(id: string) {
    const job = await this.getOrFail(id);
    await this.logs.delete({ jobId: job.id });
    await this.jobs.delete({ id: job.id });
    return { id: job.id };
  }

  /**
   * 立即执行一次，不受启停状态限制。
   *
   * @param id 任务 ID
   */
  async runOnce(id: string) {
    const job = await this.getOrFail(id);
    return this.execute(job, 'manual');
  }

  /**
   * 启停任务。
   *
   * @param id 任务 ID
   * @param status 目标状态
   */
  async setStatus(id: string, status: number) {
    const job = await this.getOrFail(id);
    job.status = status === 1 ? 1 : 0;
    await this.jobs.save(job);
    return { id: job.id, status: job.status };
  }

  /**
   * 更新任务。
   *
   * @param id 任务 ID
   * @param dto 更新入参
   */
  async update(id: string, dto: UpdateJobDto) {
    const job = await this.getOrFail(id);
    if (dto.handler !== undefined) {
      this.assertHandler(dto.handler);
      job.handler = dto.handler;
    }
    if (dto.cron !== undefined) {
      this.assertCron(dto.cron);
      job.cron = dto.cron.trim();
    }
    if (dto.name !== undefined) job.name = dto.name.trim();
    if (dto.remark !== undefined) job.remark = dto.remark;
    if (dto.retryTimes !== undefined) job.retryTimes = dto.retryTimes;
    if (dto.retryInterval !== undefined) {
      job.retryInterval = dto.retryInterval;
    }
    await this.jobs.save(job);
    return { id: job.id };
  }

  /** 校验 cron 表达式 */
  private assertCron(expression: string) {
    const error = validateCron(expression);
    if (error) throw new BadRequestException(error);
  }

  /** 校验处理器白名单 */
  private assertHandler(key: string) {
    if (!this.handlers.has(key)) {
      throw new BadRequestException(`未知的任务处理器：${key}`);
    }
  }

  /** 读取任务，不存在时 404 */
  private async getOrFail(id: string) {
    const job = await this.jobs.findOne({ where: { id } });
    if (!job) throw new NotFoundException('任务不存在');
    return job;
  }

  /** 实体转列表视图 */
  private toItem(job: JobEntity): JobItem {
    return {
      createTime: formatDateTime(job.createTime),
      cron: job.cron,
      handler: job.handler,
      handlerLabel: this.handlers.label(job.handler),
      id: job.id,
      lastMessage: job.lastMessage,
      lastRunAt: job.lastRunAt ? formatDateTime(job.lastRunAt) : null,
      lastStatus: job.lastStatus,
      name: job.name,
      remark: job.remark,
      retryInterval: job.retryInterval,
      retryTimes: job.retryTimes,
      status: job.status,
      updateTime: formatDateTime(job.updateTime),
    };
  }

  /** 实体转执行记录视图 */
  private toLogItem(log: JobLogEntity): JobLogItem {
    return {
      createTime: formatDateTime(log.createTime),
      durationMs: log.durationMs,
      handler: log.handler,
      id: log.id,
      jobId: log.jobId,
      jobName: log.jobName,
      message: log.message,
      status: log.status,
      trigger: log.trigger,
      attempt: log.attempt,
      workerId: log.workerId,
    };
  }
}

/**
 * 延迟指定毫秒。
 *
 * @param ms 毫秒
 */
function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
