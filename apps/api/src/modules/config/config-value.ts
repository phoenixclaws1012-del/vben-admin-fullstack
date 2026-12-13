import type { ConfigOptions } from '@vben/contracts';

import type { ConfigEntity } from './entities/config.entity';

import { randomInt } from 'node:crypto';

import { BadRequestException } from '@nestjs/common';

import { decryptSecret } from './config-crypto.util';
import { PASSWORD_VALUE_KEYS } from './config.constants';

/** 存储层：判断该行是否为密文 */
export function isEncryptedValue(
  row: Pick<ConfigEntity, 'configValue' | 'isEncrypted'>,
) {
  return row.isEncrypted || Boolean(row.configValue?.startsWith('enc:v1:'));
}

/** 解密参数值，兼容历史明文 */
export function decryptValue(
  row: Pick<ConfigEntity, 'configValue' | 'isEncrypted'>,
): string {
  if (!row.configValue) return '';
  return isEncryptedValue(row)
    ? decryptSecret(row.configValue)
    : row.configValue;
}

/** 把存储的字符串转成前端需要的类型 */
export function castValue(value: string, valueType: string) {
  switch (valueType) {
    case 'boolean': {
      return value === 'true' || value === '1';
    }
    case 'json': {
      try {
        return JSON.parse(value);
      } catch {
        return value;
      }
    }
    case 'number': {
      const num = Number(value);
      return Number.isFinite(num) ? num : value;
    }
    default: {
      return value;
    }
  }
}

/** 按类型转换并校验参数值；敏感值校验由调用方注入，避免纯函数依赖服务 */
export async function normalizeValue(
  valueType: string,
  raw: string,
  options: ConfigOptions | null | undefined,
  extra: {
    allowEmpty: boolean;
    /** 敏感值落库前的额外校验（密码策略等） */
    validateSecret?: (value: string) => Promise<void> | void;
  },
): Promise<string> {
  const value = String(raw ?? '').trim();
  if (!value && !extra.allowEmpty) {
    throw new BadRequestException('配置值不能为空');
  }
  switch (valueType) {
    case 'boolean': {
      const lower = value.toLowerCase();
      if (!['0', '1', 'false', 'true'].includes(lower)) {
        throw new BadRequestException('布尔参数只能是 true 或 false');
      }
      return lower === 'true' || lower === '1' ? 'true' : 'false';
    }
    case 'enum': {
      const choices = options?.choices ?? [];
      if (choices.length > 0 && !choices.includes(value)) {
        throw new BadRequestException(`参数值只能是 ${choices.join(' / ')}`);
      }
      return value;
    }
    case 'json': {
      try {
        JSON.parse(value);
      } catch {
        throw new BadRequestException('JSON 参数格式不正确');
      }
      return value;
    }
    case 'number': {
      const num = Number(value);
      if (!Number.isFinite(num)) {
        throw new BadRequestException('数值参数格式不正确');
      }
      if (options?.min !== undefined && num < options.min) {
        throw new BadRequestException(`数值不能小于 ${options.min}`);
      }
      if (options?.max !== undefined && num > options.max) {
        throw new BadRequestException(`数值不能大于 ${options.max}`);
      }
      return String(num);
    }
    default: {
      if (valueType === 'secret' && extra.validateSecret) {
        await extra.validateSecret(value);
      }
      return value;
    }
  }
}

/** 是否需要按密码策略校验该键的值 */
export function isPasswordValueKey(configKey: string) {
  return PASSWORD_VALUE_KEYS.has(configKey);
}

/** 生成满足当前策略的随机密码 */
export function generatePassword(minLength: number, requireMixed: boolean) {
  const length = Math.max(12, minLength);
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz';
  const digits = '23456789';
  const pool = `${letters}${digits}`;
  const chars: string[] = [];
  if (requireMixed) {
    chars.push(
      letters[randomInt(0, letters.length)] ?? '',
      digits[randomInt(0, digits.length)] ?? '',
    );
  }
  while (chars.length < length) {
    chars.push(pool[randomInt(0, pool.length)]);
  }
  // Fisher-Yates 打乱，避免固定前两位是字母/数字
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = randomInt(0, i + 1);
    const current = chars[i] ?? '';
    chars[i] = chars[j] ?? '';
    chars[j] = current;
  }
  return chars.join('');
}

/** 变更记录里的值：敏感值打码，普通值截断 */
export function maskLogValue(value: null | string, isSecret: boolean) {
  if (value === null || value === undefined) return null;
  if (isSecret) return value ? '******' : '';
  return value.slice(0, 2000);
}
