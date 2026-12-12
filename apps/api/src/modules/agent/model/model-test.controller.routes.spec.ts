import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';

import { PERMISSIONS_KEY } from '../../../common/decorators';
import { AgentModelTestController } from './model-test.controller';

describe('agentModelTestController 模型连通性测试接口', () => {
  const proto = AgentModelTestController.prototype as unknown as Record<
    string,
    object
  >;

  it('测试连接路由绑定 Agent:Model:Edit 权限码', () => {
    const handler = proto.testModel;

    expect(Reflect.getMetadata(PATH_METADATA, handler)).toBe('model/:id/test');
    expect(Reflect.getMetadata(METHOD_METADATA, handler)).toBe(
      RequestMethod.POST,
    );
    expect(Reflect.getMetadata(PERMISSIONS_KEY, handler)).toEqual([
      'Agent:Model:Edit',
    ]);
  });
});
