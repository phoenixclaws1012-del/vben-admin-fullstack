import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { RedisService } from '../../redis/redis.service';

/** 归属地缓存秒数（7 天） */
const CACHE_TTL = 7 * 24 * 60 * 60;

/** 第三方接口超时（毫秒） */
const REQUEST_TIMEOUT = 1500;

/** 无法解析时的占位缓存值，避免反复请求 */
const UNKNOWN = '-';

/**
 * IP 归属地解析服务。
 *
 * 本机与内网地址直接本地判断，不发起外部请求；公网地址在
 * `IP_GEO_ENABLED=true` 时通过 ip-api.com 解析并缓存到 Redis，
 * 默认关闭，避免把访问者 IP 发送给第三方。
 */
@Injectable()
export class IpLocationService {
  private readonly enabled: boolean;
  private readonly logger = new Logger(IpLocationService.name);
  private readonly memory = new Map<string, string>();

  constructor(
    private readonly config: ConfigService,
    private readonly redis: RedisService,
  ) {
    const flag = String(this.config.get('IP_GEO_ENABLED', 'false'));
    this.enabled = flag.toLowerCase() === 'true';
  }

  /**
   * 解析单个 IP 的归属地。
   *
   * @param rawIp 原始 IP，可能带 IPv6 前缀
   */
  async resolve(rawIp?: null | string): Promise<string> {
    const ip = this.normalize(rawIp);
    if (!ip) return '';
    if (this.isLoopback(ip)) return '本机';
    if (this.isPrivate(ip)) return '内网';
    if (!this.enabled) return '';

    const cached = this.memory.get(ip);
    if (cached !== undefined) return cached === UNKNOWN ? '' : cached;

    const stored = await this.readCache(ip);
    if (stored !== undefined) {
      const value = stored === UNKNOWN ? '' : stored;
      this.memory.set(ip, stored);
      return value;
    }

    const value = await this.fetchLocation(ip);
    this.memory.set(ip, value || UNKNOWN);
    await this.writeCache(ip, value || UNKNOWN);
    return value;
  }

  /**
   * 批量解析归属地，返回 IP → 归属地映射。
   *
   * @param ips IP 列表，允许空值
   */
  async resolveMany(
    ips: Array<null | string | undefined>,
  ): Promise<Map<string, string>> {
    const unique = [
      ...new Set(
        ips
          .map((ip) => this.normalize(ip))
          .filter((ip): ip is string => Boolean(ip)),
      ),
    ];
    const result = new Map<string, string>();
    await Promise.all(
      unique.map(async (ip) => {
        result.set(ip, await this.resolve(ip));
      }),
    );
    return result;
  }

  /** 调用第三方接口解析，失败返回空串 */
  private async fetchLocation(ip: string): Promise<string> {
    const base = String(
      this.config.get('IP_GEO_API', 'http://ip-api.com/json'),
    ).replace(/\/$/, '');
    const url = `${base}/${encodeURIComponent(ip)}?lang=zh-CN&fields=status,country,regionName,city`;
    try {
      const response = await fetch(url, {
        signal: AbortSignal.timeout(REQUEST_TIMEOUT),
      });
      if (!response.ok) return '';
      const data = (await response.json()) as {
        city?: string;
        country?: string;
        regionName?: string;
        status?: string;
      };
      if (data.status !== 'success') return '';
      return [data.country, data.regionName, data.city]
        .filter((item): item is string => Boolean(item))
        .join(' ');
    } catch (error) {
      this.logger.warn(
        `IP 归属地解析失败 ${ip}: ${error instanceof Error ? error.message : String(error)}`,
      );
      return '';
    }
  }

  /** 是否回环地址 */
  private isLoopback(ip: string): boolean {
    return ip === '::1' || ip === 'localhost' || ip.startsWith('127.');
  }

  /** 是否内网地址 */
  private isPrivate(ip: string): boolean {
    if (!ip.includes('.')) {
      // IPv6 唯一本地地址与链路本地地址
      const lower = ip.toLowerCase();
      return (
        lower.startsWith('fc') ||
        lower.startsWith('fd') ||
        lower.startsWith('fe80')
      );
    }
    const [a, b] = ip.split('.').map(Number);
    if (a === undefined || b === undefined) return false;
    if (Number.isNaN(a) || Number.isNaN(b)) return false;
    if (a === 10) return true;
    if (a === 192 && b === 168) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    return a === 169 && b === 254;
  }

  /** 归一化 IP：去掉 IPv6 映射前缀和端口 */
  private normalize(rawIp?: null | string): string {
    if (!rawIp) return '';
    let ip = String(rawIp).trim();
    if (!ip) return '';
    if (ip.startsWith('::ffff:')) ip = ip.slice(7);
    const bracket = /^\[([^\]]+)\](?::\d+)?$/.exec(ip);
    if (bracket) return bracket[1] ?? '';
    if (/^\d{1,3}(?:\.\d{1,3}){3}:\d+$/.test(ip)) {
      return ip.split(':')[0] ?? '';
    }
    return ip;
  }

  /** 读取缓存，未命中返回 undefined */
  private async readCache(ip: string): Promise<string | undefined> {
    try {
      const value = await this.redis.get(`ipgeo:${ip}`);
      return value === null ? undefined : value;
    } catch {
      return undefined;
    }
  }

  /** 写入缓存，失败忽略 */
  private async writeCache(ip: string, value: string): Promise<void> {
    try {
      await this.redis.set(`ipgeo:${ip}`, value, CACHE_TTL);
    } catch {
      // 缓存失败不影响主流程
    }
  }
}
