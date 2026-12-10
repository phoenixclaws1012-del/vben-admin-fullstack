import {
  BadRequestException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { QueryFailedError } from 'typeorm';

import { AllExceptionsFilter } from './all-exceptions.filter';

function createHost() {
  const json = jest.fn();
  const status = jest.fn(() => ({ json }));
  const setHeader = jest.fn();
  const request = { headers: {}, method: 'GET', url: '/api/test' };
  const host = {
    switchToHttp: () => ({
      getRequest: () => request,
      getResponse: () => ({ setHeader, status }),
    }),
  } as any;
  return { host, json, setHeader, status };
}

describe('allExceptionsFilter', () => {
  it('把校验错误数组放进 details，并返回 requestId', () => {
    const { host, json, setHeader, status } = createHost();
    new AllExceptionsFilter().catch(
      new BadRequestException(['name 不能为空', 'username 不能为空']),
      host,
    );

    expect(status).toHaveBeenCalledWith(400);
    expect(setHeader).toHaveBeenCalledWith('x-request-id', expect.any(String));
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        code: -1,
        data: null,
        details: ['name 不能为空', 'username 不能为空'],
        error: 'name 不能为空；username 不能为空',
        message: 'name 不能为空；username 不能为空',
        requestId: expect.any(String),
      }),
    );
  });

  it('把数据库唯一约束错误转换为可读提示', () => {
    const { host, json, status } = createHost();
    const error = new QueryFailedError('insert', [], new Error('duplicate'));
    (error as any).driverError = {
      code: '23505',
      constraint: 'UQ_sys_user_username',
      detail: 'Key (username)=(vben) already exists.',
      message: 'duplicate key value',
    };

    new AllExceptionsFilter().catch(error, host);

    expect(status).toHaveBeenCalledWith(409);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        error: '数据已存在，请检查唯一字段',
        details: expect.objectContaining({
          dbCode: '23505',
          constraint: 'UQ_sys_user_username',
        }),
      }),
    );
  });

  it('透传业务异常显式携带的 details', () => {
    const { host, json, status } = createHost();
    new AllExceptionsFilter().catch(
      new UnprocessableEntityException({
        message:
          '该模型被以下 Agent 引用：hr、statistics，请先解除引用后再删除',
        details: { agents: ['hr', 'statistics'] },
      }),
      host,
    );

    expect(status).toHaveBeenCalledWith(422);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        message:
          '该模型被以下 Agent 引用：hr、statistics，请先解除引用后再删除',
        details: { agents: ['hr', 'statistics'] },
      }),
    );
  });

  it('未显式携带 details 时，校验错误数组仍放进 details', () => {
    const { host, json, status } = createHost();
    new AllExceptionsFilter().catch(
      new BadRequestException(['name 不能为空']),
      host,
    );

    expect(status).toHaveBeenCalledWith(400);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        details: ['name 不能为空'],
        message: 'name 不能为空',
      }),
    );
  });
});
