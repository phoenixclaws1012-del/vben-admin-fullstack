import { LoginLogService } from './login-log.service';

describe('loginLogService', () => {
  it('记录登录日志并解析浏览器/系统', async () => {
    const repo = { insert: jest.fn().mockResolvedValue({}) };
    const service = new LoginLogService(
      repo as any,
      { resolve: jest.fn() } as any,
      { resolveMany: jest.fn().mockResolvedValue(new Map()) } as any,
      { record: jest.fn() } as any,
    );
    await service.record({
      status: 1,
      username: 'vben',
      userId: 'u1',
      ip: '127.0.0.1',
      userAgent:
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/120.0 Safari/537.36',
    });
    expect(repo.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        browser: 'Chrome',
        os: 'macOS',
        status: 1,
        username: 'vben',
      }),
    );
  });

  it('未知客户端保留未知，且记录失败原因', async () => {
    const repo = { insert: jest.fn().mockResolvedValue({}) };
    const service = new LoginLogService(
      repo as any,
      { resolve: jest.fn() } as any,
      { resolveMany: jest.fn().mockResolvedValue(new Map()) } as any,
      { record: jest.fn() } as any,
    );
    await service.record({ status: 0, message: '账号或密码错误' });
    expect(repo.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        browser: '未知',
        message: '账号或密码错误',
        os: '未知',
        status: 0,
      }),
    );
  });
});
