import {
  decryptSecret,
  encryptSecret,
  isEncryptedValue,
} from './config-crypto.util';

describe('config-crypto.util', () => {
  beforeAll(() => {
    process.env.CONFIG_ENCRYPTION_KEY = 'test-config-key-for-unit-spec';
  });

  it('加密后可解密，且每次密文不同', () => {
    const first = encryptSecret('Aa123456');
    const second = encryptSecret('Aa123456');
    expect(isEncryptedValue(first)).toBe(true);
    expect(first).not.toBe(second);
    expect(decryptSecret(first)).toBe('Aa123456');
    expect(decryptSecret(second)).toBe('Aa123456');
  });

  it('历史明文原样返回', () => {
    expect(decryptSecret('legacy-plain')).toBe('legacy-plain');
    expect(decryptSecret('')).toBe('');
    expect(decryptSecret(null)).toBe('');
  });

  it('密文被篡改时解密失败', () => {
    const encrypted = encryptSecret('secret');
    expect(() => decryptSecret(`${encrypted}tampered`)).toThrow(
      'Unsupported state or unable to authenticate data',
    );
  });
});
