import type { CanActivate, ExecutionContext } from '@nestjs/common';

import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { JwtAuthGuard } from '../auth/auth.guard';
import { PermissionsGuard } from '../auth/permissions.guard';
import { DataScopeService } from '../data-scope/data-scope.service';
import { MenuService } from '../menu/menu.service';
import { AgentAuditController } from './audit.controller';
import { AgentAuditService } from './audit.service';

/** 构造带真实权限守卫的测试模块；codes 模拟当前用户被授予的权限码 */
async function compileModule(codes: string[]) {
  const jwtGuard: CanActivate = {
    canActivate: (context: ExecutionContext) => {
      context.switchToHttp().getRequest().user = {
        id: 'u-1',
        name: '用户',
        roles: ['user'],
        username: 'user1',
      };
      return true;
    },
  };

  const listMock = jest.fn().mockResolvedValue({ items: [], total: 0 });

  const moduleRef = await Test.createTestingModule({
    controllers: [AgentAuditController],
    providers: [
      { provide: AgentAuditService, useValue: { list: listMock } },
      { provide: DataScopeService, useValue: {} },
      {
        provide: MenuService,
        useValue: { codesForUser: jest.fn().mockResolvedValue(codes) },
      },
      { provide: JwtAuthGuard, useValue: jwtGuard },
      { provide: APP_GUARD, useClass: PermissionsGuard },
    ],
  }).compile();

  const app = moduleRef.createNestApplication();
  await app.init();
  return { app, listMock };
}

describe('agentAuditController 变更记录接口', () => {
  it('无 Agent:Audit:List 权限时返回 403', async () => {
    const { app } = await compileModule([]);
    try {
      const res = await request(app.getHttpServer()).get('/agent/audit/list');
      expect(res.statusCode).toBe(403);
    } finally {
      await app.close();
    }
  });

  it('拥有 Agent:Audit:List 权限时返回列表并调用服务', async () => {
    const { app, listMock } = await compileModule(['Agent:Audit:List']);
    try {
      const res = await request(app.getHttpServer()).get('/agent/audit/list');
      expect(res.statusCode).toBe(200);
      expect(listMock).toHaveBeenCalledTimes(1);
      expect(res.body).toEqual({ items: [], total: 0 });
    } finally {
      await app.close();
    }
  });
});
