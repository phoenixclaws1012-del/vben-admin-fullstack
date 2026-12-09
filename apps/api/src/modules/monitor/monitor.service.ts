import type {
  MonitorCpu,
  MonitorDatabase,
  MonitorDisk,
  MonitorMemory,
  MonitorNode,
  MonitorRedis,
  MonitorSample,
  ServerMonitor,
} from '@vben/contracts';

import { statfsSync } from 'node:fs';
import * as os from 'node:os';

import { Injectable, Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';

import { formatDateTime } from '../../common/date.util';
import { RedisService } from '../../redis/redis.service';
import { getCsvWorkerStats } from '../csv/csv-engine';

/** CPU 时间片采样，用于计算两次请求之间的使用率 */
interface CpuSample {
  idle: number;
  total: number;
}

/** 进程 CPU 采样 */
interface ProcessSample {
  at: number;
  system: number;
  user: number;
}

/** 历史采样在 Redis 中的键 */
const HISTORY_KEY = 'cache:monitor:samples';

/** 保留的采样点数，10 秒一次约 10 分钟 */
const HISTORY_SIZE = 60;

/**
 * 服务监控服务。
 *
 * 全部使用 Node 内置模块采集，不引入额外依赖；数据库与 Redis 只做轻量探测，
 * 监控接口失败时返回 connected=false，不抛异常，避免监控页整体不可用。
 */
@Injectable()
export class MonitorService {
  /** 上一次 CPU 采样 */
  private cpuSample: CpuSample | null = null;

  private readonly logger = new Logger(MonitorService.name);

  /** 上一次进程 CPU 采样 */
  private processSample: null | ProcessSample = null;

  constructor(
    private readonly dataSource: DataSource,
    private readonly redis: RedisService,
  ) {}

  /** 读取最近采样点，按时间倒序返回 */
  async history(): Promise<MonitorSample[]> {
    try {
      const rows = await this.redis.raw.lrange(HISTORY_KEY, 0, -1);
      return rows
        .map((row) => {
          try {
            return JSON.parse(row) as MonitorSample;
          } catch {
            return null;
          }
        })
        .filter((item): item is MonitorSample => item !== null)
        .toReversed();
    } catch (error) {
      this.logger.warn(`读取监控采样失败：${(error as Error).message}`);
      return [];
    }
  }

  /** 采集一次服务监控快照 */
  async snapshot(): Promise<ServerMonitor> {
    const [database, redis] = await Promise.all([
      this.databaseStatus(),
      this.redisStatus(),
    ]);
    const snapshot: ServerMonitor = {
      collectedAt: formatDateTime(new Date()),
      cpu: this.cpuStatus(),
      csvWorker: getCsvWorkerStats(),
      database,
      disk: this.diskStatus(),
      memory: this.memoryStatus(),
      node: this.nodeStatus(),
      redis,
    };
    await this.recordSample(snapshot).catch((error) => {
      this.logger.warn(`写入监控采样失败：${(error as Error).message}`);
    });
    return snapshot;
  }

  /** CPU 使用率：优先用两次采样差值，首次请求用负载估算 */
  private cpuStatus(): MonitorCpu {
    const cpus = os.cpus();
    const cores = cpus.length || 1;
    let idle = 0;
    let total = 0;
    for (const cpu of cpus) {
      idle += cpu.times.idle;
      total +=
        cpu.times.user +
        cpu.times.nice +
        cpu.times.sys +
        cpu.times.idle +
        cpu.times.irq;
    }

    const now = Date.now();
    let usagePercent: number;
    if (this.cpuSample) {
      const idleDelta = idle - this.cpuSample.idle;
      const totalDelta = total - this.cpuSample.total;
      usagePercent =
        totalDelta > 0
          ? Math.min(100, Math.max(0, (1 - idleDelta / totalDelta) * 100))
          : 0;
    } else {
      usagePercent = Math.min(100, (os.loadavg()[0] / cores) * 100);
    }
    this.cpuSample = { idle, total };

    const usage = process.cpuUsage();
    let processPercent = 0;
    if (this.processSample) {
      const elapsed = (now - this.processSample.at) * 1000;
      if (elapsed > 0) {
        const used =
          usage.user -
          this.processSample.user +
          (usage.system - this.processSample.system);
        processPercent = Math.min(100, (used / elapsed) * 100);
      }
    }
    this.processSample = {
      at: now,
      system: usage.system,
      user: usage.user,
    };

    return {
      cores,
      load1: round(os.loadavg()[0]),
      load5: round(os.loadavg()[1]),
      load15: round(os.loadavg()[2]),
      model: cpus[0]?.model?.trim() ?? '未知',
      processPercent: round(processPercent),
      usagePercent: round(usagePercent),
    };
  }

  /** 数据库连通性、查询延迟与连接数 */
  private async databaseStatus(): Promise<MonitorDatabase> {
    const startedAt = Date.now();
    try {
      await this.dataSource.query('SELECT 1');
      const latencyMs = Date.now() - startedAt;
      const rows = await this.dataSource.query(
        'SELECT count(*)::int AS count FROM pg_stat_activity WHERE datname = current_database()',
      );
      const connections = Number(rows?.[0]?.count ?? 0);
      return { connected: true, connections, latencyMs };
    } catch (error) {
      return {
        connected: false,
        connections: 0,
        error: (error as Error).message,
        latencyMs: Date.now() - startedAt,
      };
    }
  }

  /** 根分区磁盘使用情况 */
  private diskStatus(): MonitorDisk {
    try {
      const stats = statfsSync('/');
      const total = stats.blocks * stats.bsize;
      const free = stats.bavail * stats.bsize;
      const used = total - free;
      return {
        free,
        path: '/',
        total,
        usagePercent: total > 0 ? round((used / total) * 100) : 0,
        used,
      };
    } catch (error) {
      this.logger.warn(`读取磁盘信息失败：${(error as Error).message}`);
      return { free: 0, path: '/', total: 0, usagePercent: 0, used: 0 };
    }
  }

  /** 物理内存与进程内存 */
  private memoryStatus(): MonitorMemory {
    const total = os.totalmem();
    const free = os.freemem();
    const used = total - free;
    const usage = process.memoryUsage();
    return {
      external: usage.external,
      free,
      heapTotal: usage.heapTotal,
      heapUsed: usage.heapUsed,
      processRss: usage.rss,
      total,
      usagePercent: total > 0 ? round((used / total) * 100) : 0,
      used,
    };
  }

  /** Node 与进程运行信息 */
  private nodeStatus(): MonitorNode {
    return {
      arch: process.arch,
      env: process.env.NODE_ENV ?? 'development',
      pid: process.pid,
      platform: process.platform,
      processUptime: Math.round(process.uptime()),
      uptime: Math.round(os.uptime()),
      version: process.version,
    };
  }

  /** 追加采样点并裁剪到固定长度，保留 1 小时 */
  private async recordSample(snapshot: ServerMonitor) {
    const sample: MonitorSample = {
      collectedAt: snapshot.collectedAt,
      cpuPercent: snapshot.cpu.usagePercent,
      databaseConnected: snapshot.database.connected,
      databaseLatencyMs: snapshot.database.latencyMs,
      diskPercent: snapshot.disk.usagePercent,
      memoryPercent: snapshot.memory.usagePercent,
      processPercent: snapshot.cpu.processPercent,
      redisConnected: snapshot.redis.connected,
      redisLatencyMs: snapshot.redis.latencyMs,
    };
    await this.redis.raw
      .multi()
      .rpush(HISTORY_KEY, JSON.stringify(sample))
      .ltrim(HISTORY_KEY, -HISTORY_SIZE, -1)
      .expire(HISTORY_KEY, 3600)
      .exec();
  }

  /** Redis 连通性、内存与命中率 */
  private async redisStatus(): Promise<MonitorRedis> {
    const startedAt = Date.now();
    try {
      const latencyMs = await this.redis.ping();
      const info = await this.redis.info();
      const keys = await this.redis.raw.dbsize();
      const hits = Number(info.keyspace_hits ?? 0);
      const misses = Number(info.keyspace_misses ?? 0);
      const total = hits + misses;
      return {
        clients: Number(info.connected_clients ?? 0),
        connected: true,
        hitRate: total > 0 ? round((hits / total) * 100) : 0,
        keys,
        latencyMs,
        usedMemory: info.used_memory_human ?? '0B',
        version: info.redis_version ?? 'unknown',
      };
    } catch (error) {
      return {
        clients: 0,
        connected: false,
        error: (error as Error).message,
        hitRate: 0,
        keys: 0,
        latencyMs: Date.now() - startedAt,
        usedMemory: '0B',
        version: 'unknown',
      };
    }
  }
}

/** 保留两位小数 */
function round(value: number): number {
  return Math.round(value * 100) / 100;
}
