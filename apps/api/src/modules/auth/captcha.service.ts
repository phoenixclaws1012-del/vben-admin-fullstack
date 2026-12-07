import { randomInt, randomUUID } from 'node:crypto';

import { BadRequestException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { RedisService } from '../../redis/redis.service';

/** 验证码字符集，去掉 0/O/1/I 等易混字符 */
const CHARS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

/** 验证码有效期（秒） */
const TTL_SECONDS = 120;

/**
 * 图形验证码服务。
 *
 * 通过 `CAPTCHA_ENABLED=true` 开启登录验证码；默认关闭以兼容本地演示与自动化测试。
 * 开启后登录必须携带 `captchaId` 与 `captchaCode`，验证码一次性使用。
 */
@Injectable()
export class CaptchaService {
  /** 是否开启登录验证码 */
  get enabled() {
    return (
      String(this.config.get('CAPTCHA_ENABLED', 'false')).toLowerCase() ===
      'true'
    );
  }

  constructor(
    private readonly redis: RedisService,
    private readonly config: ConfigService,
  ) {}

  /**
   * 生成一张 4 位字符验证码，答案写入 Redis。
   *
   * 未开启时返回 `{ enabled: false }`，前端据此隐藏验证码输入。
   */
  async create() {
    if (!this.enabled) {
      return { enabled: false as const };
    }
    const text = this.randomText();
    const id = randomUUID();
    await this.redis.set(`captcha:${id}`, text, TTL_SECONDS);
    return {
      enabled: true as const,
      id,
      image: this.toSvgDataUrl(text),
      expiresIn: TTL_SECONDS,
    };
  }

  /**
   * 校验验证码，无论成功失败都会立即失效。
   *
   * @param id 验证码 ID
   * @param code 用户输入
   */
  async verify(id?: string, code?: string) {
    if (!this.enabled) return;
    if (!id || !code) {
      throw new BadRequestException('请输入图形验证码');
    }
    const key = `captcha:${id}`;
    const expected = await this.redis.get(key);
    await this.redis.del(key);
    if (!expected || expected.toUpperCase() !== code.trim().toUpperCase()) {
      throw new BadRequestException('验证码错误或已过期');
    }
  }

  private randomText(length = 4) {
    return Array.from({ length }, () => CHARS[randomInt(0, CHARS.length)]).join(
      '',
    );
  }

  /** 生成带轻微扰动与干扰线的 SVG，并转为 data URL */
  private toSvgDataUrl(text: string) {
    const chars = [...text]
      .map((char, index) => {
        const x = 16 + index * 26 + randomInt(-2, 3);
        const y = 28 + randomInt(-3, 3);
        const rotate = randomInt(-18, 19);
        const color = ['#1f2937', '#334155', '#0f172a'][randomInt(0, 3)];
        return `<text x="${x}" y="${y}" font-size="26" font-family="'Menlo','Consolas',monospace" font-weight="700" fill="${color}" transform="rotate(${rotate} ${x} ${y})">${char}</text>`;
      })
      .join('');
    const lines = Array.from({ length: 3 }, () => {
      const x1 = randomInt(0, 120);
      const y1 = randomInt(0, 40);
      const x2 = randomInt(0, 120);
      const y2 = randomInt(0, 40);
      return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#94a3b8" stroke-width="1" opacity="0.6"/>`;
    }).join('');
    const dots = Array.from({ length: 24 }, () => {
      const cx = randomInt(0, 120);
      const cy = randomInt(0, 40);
      return `<circle cx="${cx}" cy="${cy}" r="1" fill="#64748b" opacity="0.5"/>`;
    }).join('');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="40" viewBox="0 0 120 40"><rect width="120" height="40" fill="#f1f5f9"/>${lines}${dots}${chars}</svg>`;
    return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
  }
}
