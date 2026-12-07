import { BadRequestException } from '@nestjs/common';

import { CaptchaService } from './captcha.service';

function createService(enabled: boolean) {
  const redis = {
    del: jest.fn().mockResolvedValue(1),
    get: jest.fn(),
    set: jest.fn().mockResolvedValue('OK'),
  };
  const config = {
    get: jest.fn((key: string, fallback?: string) =>
      key === 'CAPTCHA_ENABLED' ? String(enabled) : fallback,
    ),
  };
  return {
    redis,
    service: new CaptchaService(redis as any, config as any),
  };
}

describe('captcha service', () => {
  it('returns no captcha when disabled', async () => {
    const { service, redis } = createService(false);
    await expect(service.create()).resolves.toEqual({ enabled: false });
    await expect(service.verify()).resolves.toBeUndefined();
    expect(redis.set).not.toHaveBeenCalled();
  });

  it('returns svg data url and stores answer when enabled', async () => {
    const { service, redis } = createService(true);
    const result = await service.create();
    expect(result.enabled).toBe(true);
    if (!result.enabled) return;
    expect(result.id).toBeTruthy();
    expect(result.image.startsWith('data:image/svg+xml;base64,')).toBe(true);
    expect(redis.set).toHaveBeenCalledWith(
      `captcha:${result.id}`,
      expect.any(String),
      120,
    );
  });

  it('verifies once and invalidates the code', async () => {
    const { service, redis } = createService(true);
    redis.get.mockResolvedValue('AB34');
    await expect(service.verify('id-1', 'ab34')).resolves.toBeUndefined();
    expect(redis.del).toHaveBeenCalledWith('captcha:id-1');
  });

  it('rejects wrong or expired code', async () => {
    const { service, redis } = createService(true);
    redis.get.mockResolvedValue(null);
    await expect(service.verify('id-2', 'AB34')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    redis.get.mockResolvedValue('AB34');
    await expect(service.verify('id-3', 'ZZZZ')).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('rejects missing id or input', async () => {
    const { service } = createService(true);
    await expect(service.verify()).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.verify('id', '')).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});
