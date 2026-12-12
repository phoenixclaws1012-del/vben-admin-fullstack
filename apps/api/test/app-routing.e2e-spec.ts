import type { INestApplication } from '@nestjs/common';

import { Test } from '@nestjs/testing';
import request from 'supertest';

import { AppModule } from '../src/app.module';

/**
 * 路由装配冒烟：验证 AppModule 完整启动后业务路由真的注册上了。
 *
 * 这里刻意选择 agent 系列路由：agent 模块传递依赖 agent-tools → `ai`（ESM-only），
 * 路由能返回 401（而不是 404）即说明整条依赖链已被真实加载，
 * 而不是靠跳过/屏蔽 ESM 依赖换来的“假通过”。
 */
describe('App routing (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('POST /api/agent/tool/:id/trial 已注册并受鉴权保护', async () => {
    await request(app.getHttpServer())
      .post('/api/agent/tool/not-exist/trial')
      .send({ input: {} })
      .expect(401);
  });
});
