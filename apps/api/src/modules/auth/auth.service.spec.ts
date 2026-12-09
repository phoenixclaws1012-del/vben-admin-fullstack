import { HttpException } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';

import { AuthService } from './auth.service';

describe('auth service', () => {
  let config: { get: jest.Mock };
  let jwt: { signAsync: jest.Mock; verifyAsync: jest.Mock };
  let loginLogs: { record: jest.Mock };
  let menus: Record<string, never>;
  let redis: {
    del: jest.Mock;
    expire: jest.Mock;
    get: jest.Mock;
    incr: jest.Mock;
    set: jest.Mock;
  };
  let session: {
    allowMultiDevice: jest.Mock;
    create: jest.Mock;
    get: jest.Mock;
    isIdleExpired: jest.Mock;
    isSameRefreshToken: jest.Mock;
    revoke: jest.Mock;
    revokeUser: jest.Mock;
    touch: jest.Mock;
  };
  let service: AuthService;
  let systemConfig: { getNumber: jest.Mock; getString: jest.Mock };
  let users: {
    findById: jest.Mock;
    findByIdWithPassword: jest.Mock;
    findByUsername: jest.Mock;
    roleNames: jest.Mock;
    save: jest.Mock;
    updatePassword: jest.Mock;
  };

  beforeEach(() => {
    users = {
      findById: jest.fn(),
      findByIdWithPassword: jest.fn(),
      findByUsername: jest.fn(),
      roleNames: jest.fn().mockResolvedValue([]),
      save: jest.fn(),
      updatePassword: jest.fn(),
    };
    menus = {};
    jwt = {
      signAsync: jest.fn().mockResolvedValue('signed-token'),
      verifyAsync: jest.fn(),
    };
    loginLogs = { record: jest.fn().mockResolvedValue(undefined) };
    config = { get: jest.fn((_key: string, fallback: string) => fallback) };
    redis = {
      del: jest.fn().mockResolvedValue(1),
      expire: jest.fn().mockResolvedValue(1),
      get: jest.fn().mockResolvedValue(null),
      incr: jest.fn().mockResolvedValue(1),
      set: jest.fn().mockResolvedValue('OK'),
    };
    session = {
      allowMultiDevice: jest.fn().mockResolvedValue(true),
      create: jest.fn().mockResolvedValue('sid-1'),
      get: jest.fn().mockResolvedValue(null),
      isIdleExpired: jest.fn().mockResolvedValue(false),
      isSameRefreshToken: jest.fn().mockReturnValue(true),
      revoke: jest.fn().mockResolvedValue(undefined),
      revokeUser: jest.fn().mockResolvedValue(undefined),
      touch: jest.fn().mockResolvedValue(undefined),
    };
    systemConfig = {
      getNumber: jest.fn().mockResolvedValue(0),
      getString: jest.fn().mockResolvedValue(''),
    };
    service = new AuthService(
      users as any,
      menus as any,
      jwt as any,
      config as any,
      redis as any,
      session as any,
      loginLogs as any,
      systemConfig as any,
    );
  });

  it('账号失败次数达到上限时拒绝登录', async () => {
    redis.get.mockResolvedValueOnce('5').mockResolvedValueOnce('0');

    await expect(
      service.login('admin', '123456', '1.1.1.1'),
    ).rejects.toMatchObject({ status: 429 });
    expect(users.findByUsername).not.toHaveBeenCalled();
  });

  it('密码错误时记录失败次数', async () => {
    users.findByUsername.mockResolvedValue(null);

    await expect(
      service.login('admin', 'wrong', '1.1.1.1'),
    ).rejects.toBeDefined();
    expect(redis.incr).toHaveBeenCalledWith('auth:login:fail:account:admin');
    expect(redis.incr).toHaveBeenCalledWith('auth:login:fail:ip:1.1.1.1');
    expect(redis.expire).toHaveBeenCalledTimes(2);
  });

  it('登录成功后清除账号失败计数', async () => {
    users.findByUsername.mockResolvedValue({
      id: 'u1',
      password: bcrypt.hashSync('123456', 4),
      roles: ['user'],
      status: 1,
      username: 'admin',
    });

    const result = await service.login('admin', '123456', '1.1.1.1');

    expect(result.accessToken).toBe('signed-token');
    expect(redis.del).toHaveBeenCalledWith('auth:login:fail:account:admin');
    expect(session.create).toHaveBeenCalledWith(
      expect.objectContaining({
        refreshToken: 'signed-token',
        userId: 'u1',
        username: 'admin',
      }),
      expect.any(String),
    );
  });

  it('登录 IP 不在白名单时拒绝', async () => {
    systemConfig.getString.mockResolvedValue('10.0.0.0/8, 192.168.0.0/16');

    await expect(
      service.login('admin', '123456', '8.8.8.8'),
    ).rejects.toMatchObject({ status: 403 });
    expect(users.findByUsername).not.toHaveBeenCalled();
  });

  it('密码超过有效期时登录强制改密', async () => {
    systemConfig.getNumber.mockResolvedValue(30);
    const old = new Date(Date.now() - 31 * 24 * 60 * 60 * 1000);
    users.findByUsername.mockResolvedValue({
      createTime: old,
      id: 'u1',
      mustChangePassword: false,
      password: bcrypt.hashSync('123456', 4),
      passwordUpdatedAt: old,
      roles: ['user'],
      status: 1,
      username: 'admin',
    });

    const result = await service.login('admin', '123456', '1.1.1.1');

    expect(result.user.mustChangePassword).toBe(true);
    expect(users.save).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'u1', mustChangePassword: true }),
    );
  });

  it('密码未超过有效期时不强制改密', async () => {
    systemConfig.getNumber.mockResolvedValue(30);
    users.findByUsername.mockResolvedValue({
      createTime: new Date(),
      id: 'u1',
      mustChangePassword: false,
      password: bcrypt.hashSync('123456', 4),
      passwordUpdatedAt: new Date(Date.now() - 29 * 24 * 60 * 60 * 1000),
      roles: ['user'],
      status: 1,
      username: 'admin',
    });

    const result = await service.login('admin', '123456', '1.1.1.1');

    expect(result.user.mustChangePassword).toBe(false);
    expect(users.save).not.toHaveBeenCalled();
  });

  it('修改密码成功后更新密码并吊销 refresh token', async () => {
    users.findByIdWithPassword.mockResolvedValue({
      id: 'u1',
      password: bcrypt.hashSync('oldPass123', 4),
    });

    await service.changePassword('u1', 'oldPass123', 'newPass123');

    expect(users.updatePassword).toHaveBeenCalledWith(
      'u1',
      expect.any(String),
      false,
    );
    expect(session.revokeUser).toHaveBeenCalledWith('u1');
  });

  it('原密码不正确时拒绝修改', async () => {
    users.findByIdWithPassword.mockResolvedValue({
      id: 'u1',
      password: bcrypt.hashSync('oldPass123', 4),
    });

    await expect(
      service.changePassword('u1', 'badPass123', 'newPass123'),
    ).rejects.toBeDefined();
    expect(users.updatePassword).not.toHaveBeenCalled();
  });

  it('新密码与原密码相同时拒绝修改', async () => {
    users.findByIdWithPassword.mockResolvedValue({
      id: 'u1',
      password: bcrypt.hashSync('samePass123', 4),
    });

    await expect(
      service.changePassword('u1', 'samePass123', 'samePass123'),
    ).rejects.toBeDefined();
  });

  it('登录锁定异常带回 429 状态', async () => {
    redis.get.mockResolvedValue('20');
    await expect(service.login('admin', '123456', '1.1.1.1')).rejects.toThrow(
      HttpException,
    );
  });

  it('退出登录记录登录日志并吊销当前会话', async () => {
    await service.logout(
      'u1',
      { name: '管理员', sid: 'sid-1', username: 'admin' },
      '1.1.1.1',
      'jest',
    );

    expect(session.revoke).toHaveBeenCalledWith('sid-1');
    expect(loginLogs.record).toHaveBeenCalledWith(
      expect.objectContaining({ message: '退出登录', status: 1, userId: 'u1' }),
    );
  });

  it('刷新令牌缺失时记录失败日志', async () => {
    await expect(service.refresh('', '1.1.1.1')).rejects.toBeDefined();
    expect(loginLogs.record).toHaveBeenCalledWith(
      expect.objectContaining({ message: '刷新令牌缺失', status: 0 }),
    );
  });

  it('刷新令牌成功时记录成功日志', async () => {
    jwt.verifyAsync.mockResolvedValue({
      sub: 'u1',
      username: 'admin',
      sid: 'sid-1',
    });
    session.get.mockResolvedValue({
      lastActiveAt: Date.now(),
      refreshHash: 'hash',
      sid: 'sid-1',
      userId: 'u1',
    });
    users.findById.mockResolvedValue({
      id: 'u1',
      name: '管理员',
      status: 1,
      username: 'admin',
    });

    await expect(
      service.refresh('refresh-token', '1.1.1.1', 'jest'),
    ).resolves.toBe('signed-token');
    expect(loginLogs.record).toHaveBeenCalledWith(
      expect.objectContaining({
        message: '刷新令牌成功',
        status: 1,
        userId: 'u1',
      }),
    );
  });

  it('会话已被强制下线时拒绝刷新', async () => {
    jwt.verifyAsync.mockResolvedValue({
      sub: 'u1',
      username: 'admin',
      sid: 'sid-1',
    });
    session.get.mockResolvedValue(null);

    await expect(
      service.refresh('refresh-token', '1.1.1.1', 'jest'),
    ).rejects.toBeDefined();
    expect(loginLogs.record).toHaveBeenCalledWith(
      expect.objectContaining({ message: '会话已失效', status: 0 }),
    );
  });
});
