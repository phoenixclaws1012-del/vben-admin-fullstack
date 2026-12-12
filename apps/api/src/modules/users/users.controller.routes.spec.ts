import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';

import { UsersController } from './users.controller';

/**
 * 回归保护：`@Get(':id')` 必须排在所有静态 GET 路由之后，
 * 否则 `/system/user/list` 会被当成 id 解析并返回 400。
 */
// oxlint-disable-next-line vitest/prefer-lowercase-title -- Nest Jest 用例，命名与 controller 对齐
describe('UsersController 路由顺序', () => {
  const proto = UsersController.prototype as unknown as Record<string, object>;
  const routes = Object.getOwnPropertyNames(proto)
    .filter((name) => name !== 'constructor')
    .map((name) => ({
      path: Reflect.getMetadata(PATH_METADATA, proto[name]),
      method: Reflect.getMetadata(METHOD_METADATA, proto[name]),
      name,
    }));

  const getIdIndex = routes.findIndex(
    (route) => route.path === ':id' && route.method === 0,
  );
  const staticGets = ['list', 'export', 'options', 'import-template'];

  it.each(staticGets)('静态路由 %s 在 :id 之前注册', (path) => {
    const index = routes.findIndex(
      (route) => route.path === path && route.method === 0,
    );
    expect(index).toBeGreaterThanOrEqual(0);
    expect(index).toBeLessThan(getIdIndex);
  });
});
