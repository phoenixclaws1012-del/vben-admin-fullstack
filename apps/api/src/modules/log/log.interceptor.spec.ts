import type { CallHandler, ExecutionContext } from '@nestjs/common';

import { HttpException } from '@nestjs/common';
import { of, throwError } from 'rxjs';

import { LogInterceptor } from './log.interceptor';
import { LogService } from './log.service';

/** 构造 HTTP 执行上下文 */
function createContext(
  method: string,
  url: string,
  body: any = {},
): ExecutionContext {
  const request = {
    body,
    ip: '127.0.0.1',
    method,
    originalUrl: url,
    user: { id: 'user-1', name: '张三', username: 'zhangsan' },
  };
  return {
    getType: () => 'http',
    switchToHttp: () => ({
      getRequest: () => request,
      getResponse: () => ({ statusCode: method === 'POST' ? 201 : 200 }),
    }),
  } as any;
}

/** 等待微任务与日志写入完成 */
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('logInterceptor', () => {
  let record: jest.Mock;
  let interceptor: LogInterceptor;

  beforeEach(() => {
    record = jest.fn().mockResolvedValue(undefined);
    interceptor = new LogInterceptor({ record } as unknown as LogService);
  });

  it('跳过 GET 请求', async () => {
    const next: CallHandler = { handle: () => of({ ok: true }) };
    interceptor.intercept(createContext('GET', '/api/system/user/list'), next);
    await flush();
    expect(record).not.toHaveBeenCalled();
  });

  it('跳过非系统管理路径', async () => {
    const next: CallHandler = { handle: () => of({ ok: true }) };
    interceptor
      .intercept(createContext('POST', '/api/auth/login'), next)
      .subscribe();
    await flush();
    expect(record).not.toHaveBeenCalled();
  });

  it('记录系统写操作并对密码脱敏', async () => {
    const next: CallHandler = { handle: () => of({ id: '1' }) };
    interceptor
      .intercept(
        createContext('POST', '/api/system/user', {
          name: '李四',
          password: 'secret123',
          username: 'lisi',
        }),
        next,
      )
      .subscribe();
    await flush();

    expect(record).toHaveBeenCalledTimes(1);
    const log = record.mock.calls[0]?.[0];
    expect(log).toMatchObject({
      action: 'create',
      method: 'POST',
      module: 'user',
      name: '张三',
      path: '/system/user',
      status: 1,
      username: 'zhangsan',
    });
    expect(log.params.password).toBe('***');
    expect(log.params.username).toBe('lisi');
  });

  it('记录失败请求的状态码与错误信息', async () => {
    const next: CallHandler = {
      handle: () => throwError(() => new HttpException('角色不存在', 404)),
    };
    interceptor
      .intercept(createContext('DELETE', '/api/system/role/1'), next)
      .subscribe({ error: () => {} });
    await flush();

    expect(record).toHaveBeenCalledTimes(1);
    expect(record.mock.calls[0]?.[0]).toMatchObject({
      action: 'delete',
      errorMessage: '角色不存在',
      httpStatus: 404,
      status: 0,
    });
  });

  it('把 clear 接口识别为清空动作', async () => {
    const next: CallHandler = { handle: () => of({ deleted: 3 }) };
    interceptor
      .intercept(createContext('DELETE', '/api/system/log/clear'), next)
      .subscribe();
    await flush();

    expect(record.mock.calls[0]?.[0]).toMatchObject({
      action: 'clear',
      module: 'log',
      path: '/system/log/clear',
    });
  });

  it('记录缓存清理', async () => {
    const next: CallHandler = { handle: () => of({ cleared: 1 }) };
    interceptor
      .intercept(
        createContext('POST', '/api/system/cache/clear', { group: 'menu' }),
        next,
      )
      .subscribe();
    await flush();

    expect(record.mock.calls[0]?.[0]).toMatchObject({
      action: 'clear',
      module: 'cache',
      params: { group: 'menu' },
    });
  });

  it('记录强制下线', async () => {
    const next: CallHandler = { handle: () => of({ revoked: 1 }) };
    interceptor
      .intercept(
        createContext('DELETE', '/api/system/online/session-1', {}),
        next,
      )
      .subscribe();
    await flush();

    expect(record.mock.calls[0]?.[0]).toMatchObject({
      action: 'forceLogout',
      module: 'online',
      path: '/system/online/session-1',
    });
  });
});
