import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';

import { PERMISSIONS_KEY } from '../../../common/decorators';
import { AgentConfigController } from './config.controller';

describe('agentConfigController 配置接口路由', () => {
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

  it('删除全部版本路由绑定 DELETE definition/:id/versions 与 Definition:Edit', () => {
    const handler = proto.removeAllDefinitionVersions;

    expect(Reflect.getMetadata(PATH_METADATA, handler)).toBe(
      'definition/:id/versions',
    );
    expect(Reflect.getMetadata(METHOD_METADATA, handler)).toBe(
      RequestMethod.DELETE,
    );
    expect(Reflect.getMetadata(PERMISSIONS_KEY, handler)).toEqual([
      'Agent:Definition:Edit',
    ]);
  });

  it('模型引用明细路由绑定 GET model/:id/references 与 Model:List', () => {
    const handler = proto.listModelReferences;

    expect(Reflect.getMetadata(PATH_METADATA, handler)).toBe(
      'model/:id/references',
    );
    expect(Reflect.getMetadata(METHOD_METADATA, handler)).toBe(
      RequestMethod.GET,
    );
    expect(Reflect.getMetadata(PERMISSIONS_KEY, handler)).toEqual([
      'Agent:Model:List',
    ]);
  });
});
