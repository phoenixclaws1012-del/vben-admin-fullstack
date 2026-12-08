import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from 'node:crypto';

/** 密文前缀，用于识别历史明文与不同算法版本 */
const PREFIX = 'enc:v1:';

/** 初始向量长度 */
const IV_LENGTH = 12;

/** 开发环境兜底密钥；生产必须通过环境变量提供 */
const DEV_FALLBACK_KEY = 'vben-dev-config-encryption-key-change-me';

/**
 * 解析配置加密密钥。
 *
 * 任意长度字符串经 SHA-256 派生为 32 字节 AES-256 密钥；生产环境缺失直接报错。
 */
function resolveKey(): Buffer {
  const raw = process.env.CONFIG_ENCRYPTION_KEY;
  if (!raw) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error(
        'CONFIG_ENCRYPTION_KEY 未配置，生产环境必须提供参数加密密钥',
      );
    }
    return createHash('sha256').update(DEV_FALLBACK_KEY).digest();
  }
  return createHash('sha256').update(raw).digest();
}

/**
 * 判断值是否为当前格式的密文。
 *
 * @param value 存储值
 */
export function isEncryptedValue(value: null | string | undefined): boolean {
  return Boolean(value?.startsWith(PREFIX));
}

/**
 * 加密敏感参数值。
 *
 * @param plain 明文
 */
export function encryptSecret(plain: string): string {
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv('aes-256-gcm', resolveKey(), iv);
  const encrypted = Buffer.concat([
    cipher.update(plain, 'utf8'),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return `${PREFIX}${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
}

/**
 * 解密敏感参数值；非密文原样返回，兼容历史数据。
 *
 * @param value 存储值
 */
export function decryptSecret(value: null | string | undefined): string {
  if (!value) return '';
  if (!value.startsWith(PREFIX)) return value;
  const body = value.slice(PREFIX.length);
  const [ivText, tagText, dataText] = body.split(':');
  if (!ivText || !tagText || !dataText) {
    throw new Error('参数密文格式不正确');
  }
  const decipher = createDecipheriv(
    'aes-256-gcm',
    resolveKey(),
    Buffer.from(ivText, 'base64'),
  );
  decipher.setAuthTag(Buffer.from(tagText, 'base64'));
  const plain = Buffer.concat([
    decipher.update(Buffer.from(dataText, 'base64')),
    decipher.final(),
  ]);
  return plain.toString('utf8');
}

/** 供启动检查使用的密钥状态 */
export function encryptionKeyReady(): boolean {
  return Boolean(process.env.CONFIG_ENCRYPTION_KEY);
}

/** 供日志提示的开发兜底标记 */
export function usingDevFallbackKey(): boolean {
  return !encryptionKeyReady() && process.env.NODE_ENV !== 'production';
}
