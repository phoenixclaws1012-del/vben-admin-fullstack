import type { InitPasswordMode } from '@vben/contracts';

import { BadRequestException, Injectable } from '@nestjs/common';

import { ConfigCacheService } from './config-cache.service';
import { generatePassword } from './config-value';

/**
 * 系统参数服务。
 *
 * 所有业务读取都走这里，避免散落的 `process.env` 与魔法数字；
 * 维护类写操作见 `ConfigAdminService`，变更记录见 `ConfigLogService`。
 */
@Injectable()
export class SystemConfigService {
  constructor(private readonly cache: ConfigCacheService) {}

  /**
   * 校验密码强度，失败抛出 400。
   *
   * @param password 明文密码
   * @param username 登录账号
   */
  async assertPasswordStrength(password: string, username?: string) {
    const { minLength, requireMixed } = await this.passwordPolicy();
    if (!password || password.length < minLength) {
      throw new BadRequestException(`密码至少 ${minLength} 位`);
    }
    if (password.length > 64) {
      throw new BadRequestException('密码不能超过 64 位');
    }
    if (requireMixed && !(/[A-Za-z]/.test(password) && /\d/.test(password))) {
      throw new BadRequestException('密码需同时包含字母和数字');
    }
    if (username && password.toLowerCase() === username.toLowerCase()) {
      throw new BadRequestException('密码不能与登录账号相同');
    }
  }

  /** 读取布尔参数 */
  async getBoolean(key: string, fallback: boolean): Promise<boolean> {
    const raw = await this.getString(key, String(fallback));
    const value = raw.toLowerCase();
    if (['1', 'on', 'true', 'yes'].includes(value)) return true;
    if (['0', 'false', 'no', 'off'].includes(value)) return false;
    return fallback;
  }

  /** 读取数值参数 */
  async getNumber(key: string, fallback: number): Promise<number> {
    const value = Number(await this.getString(key, String(fallback)));
    return Number.isFinite(value) ? value : fallback;
  }

  /** 读取参数原始字符串，敏感值也返回明文，仅供服务端使用 */
  async getRawValue(key: string): Promise<null | string> {
    const map = await this.cache.getMap();
    const value = map[key];
    return value === undefined ? null : value;
  }

  /** 读取字符串参数 */
  async getString(key: string, fallback = ''): Promise<string> {
    const map = await this.cache.getMap();
    const value = map[key];
    return value === undefined || value === null ? fallback : String(value);
  }

  /**
   * 初始密码策略。
   *
   * @param kind init 新增用户、reset 重置密码
   */
  async initPasswordPolicy(kind: 'init' | 'reset') {
    const prefix = kind === 'init' ? 'user.initPassword' : 'user.resetPassword';
    const rawMode = await this.getString(`${prefix}.mode`, 'manual');
    const mode: InitPasswordMode = ['fixed', 'manual', 'random'].includes(
      rawMode,
    )
      ? (rawMode as InitPasswordMode)
      : 'manual';
    return {
      forceChange: await this.getBoolean(`${prefix}.forceChange`, true),
      mode,
    };
  }

  /** 密码策略，新增/重置/改密共用 */
  async passwordPolicy() {
    return {
      expireDays: await this.getNumber('security.password.expireDays', 0),
      minLength: await this.getNumber('security.password.minLength', 8),
      requireMixed: await this.getBoolean(
        'security.password.requireMixed',
        true,
      ),
    };
  }

  /** 公开参数，供前端启动时拉取分页、上传限制与水印开关 */
  async publicConfigs() {
    return this.cache.publicConfigs();
  }

  /**
   * 解析本次操作实际使用的密码。
   *
   * 请求显式传密码时以传入值为准，配置只作为默认值。
   *
   * @param kind init 新增用户、reset 重置密码
   * @param provided 调用方传入的明文密码
   * @param username 登录账号，用于禁止密码与账号相同
   */
  async resolvePassword(
    kind: 'init' | 'reset',
    provided?: string,
    username?: string,
  ) {
    if (provided) {
      await this.assertPasswordStrength(provided, username);
      return { generated: false, password: provided };
    }
    const { mode } = await this.initPasswordPolicy(kind);
    if (mode === 'manual') {
      throw new BadRequestException('请设置密码');
    }
    if (mode === 'fixed') {
      const prefix =
        kind === 'init' ? 'user.initPassword' : 'user.resetPassword';
      const fixed = await this.getString(`${prefix}.value`, '');
      if (!fixed) throw new BadRequestException('系统初始密码未配置');
      await this.assertPasswordStrength(fixed, username);
      return { generated: false, password: fixed };
    }
    const policy = await this.passwordPolicy();
    return {
      generated: true,
      password: generatePassword(policy.minLength, policy.requireMixed),
    };
  }
}
