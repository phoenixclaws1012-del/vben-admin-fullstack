import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';

import { PERMISSIONS_KEY } from '../../common/decorators';
import { AgentConfigController } from './config.controller';

describe('agentConfigController 模型删除接口', () => {
  const proto = AgentConfigController.prototype as unknown as Record<
    string,
    object
  >;

  it('删除模型路由绑定 Agent:Model:Delete 权限码', () => {
    const handler = proto.removeModel;

    expect(Reflect.getMetadata(PATH_METADATA, handler)).toBe('model/:id');
    expect(Reflect.getMetadata(METHOD_METADATA, handler)).toBe(
      RequestMethod.DELETE,
    );
    expect(Reflect.getMetadata(PERMISSIONS_KEY, handler)).toEqual([
      'Agent:Model:Delete',
    ]);
  });
});
