import type { AuthUser } from '../../common/current-user.decorator';
import type { ToolRunContext } from './tool-context';

import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { z } from 'zod';

import { ToolReferenceService } from './tool-reference.service';
import { ToolTrialService } from './tool-trial.service';

// `ai` 包是 ESM，Jest 不转译；工具本身只用到 tool() 的透传能力
jest.mock('ai', () => ({ tool: (definition: unknown) => definition }));

const user: AuthUser = {
  deptId: null,
  id: 'u1',
  name: 'Tester',
  roles: [],
  username: 'tester',
};

const resolvedScope = { all: true, deptIds: [], selfOnly: false, userId: 'u1' };

function createTrialService() {
  const toolRepo = { findOne: jest.fn() };
  const registry = { buildOne: jest.fn() };
  const dataScope = { resolve: jest.fn(async () => resolvedScope) };
  const service = new ToolTrialService(
    toolRepo as never,
    registry as never,
    dataScope as never,
  );
  return { dataScope, registry, service, toolRepo };
}

function readToolRow(key: string) {
  return {
    description: '只读工具',
    id: 't1',
    key,
    kind: 'read' as const,
  };
}

describe('toolTrialService 试运行', () => {
  it('非 read 工具（write/interactive）直接拒绝，不拿实现、不执行', async () => {
    const { registry, service, toolRepo } = createTrialService();
    toolRepo.findOne.mockResolvedValue({
      description: '交互工具',
      id: 't1',
      key: 'clarify',
      kind: 'interactive',
    });

    await expect(service.runById('t1', user, {})).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(service.runById('t1', user, {})).rejects.toThrow(
      /只有只读工具支持试运行/,
    );
    expect(registry.buildOne).not.toHaveBeenCalled();
  });

  it('入参校验失败时不执行工具，返回稳定校验文案', async () => {
    const { registry, service, toolRepo } = createTrialService();
    toolRepo.findOne.mockResolvedValue(readToolRow('search_metrics'));
    const execute = jest.fn();
    registry.buildOne.mockReturnValue({
      execute,
      inputSchema: z.object({ question: z.string().min(1) }),
    });

    const result = await service.runById('t1', user, { question: '' });

    expect(result.executed).toBe(false);
    expect(result.error).toContain('入参未通过校验');
    expect(result.result).toBeUndefined();
    expect(execute).not.toHaveBeenCalled();
  });

  it('正常只读工具执行成功，返回工具结果', async () => {
    const { registry, service, toolRepo } = createTrialService();
    toolRepo.findOne.mockResolvedValue(readToolRow('search_metrics'));
    const execute = jest.fn(async () => ({
      candidates: [{ key: 'metric_new_users', name: '新增用户数' }],
    }));
    registry.buildOne.mockReturnValue({
      execute,
      inputSchema: z.object({ question: z.string().min(1) }),
    });

    const result = await service.runById('t1', user, { question: '新增用户' });

    expect(result.executed).toBe(true);
    expect(result.error).toBeNull();
    expect(result.result).toEqual({
      candidates: [{ key: 'metric_new_users', name: '新增用户数' }],
    });
    expect(result.durationMs).toBeGreaterThanOrEqual(0);
  });

  it('依赖 artifact 落库的工具被拦截：返回 executed=false 与稳定文案，不外露内部标记', async () => {
    const { registry, service, toolRepo } = createTrialService();
    toolRepo.findOne.mockResolvedValue(readToolRow('query_metric'));
    registry.buildOne.mockImplementation((_key, context: ToolRunContext) => {
      const ctx = context;
      return {
        execute: async () => {
          await ctx.saveArtifact({
            payload: { rows: [] },
            rowCount: 1,
            type: 'table',
          });
          return {};
        },
        inputSchema: z.object({}),
      };
    });

    const result = await service.runById('t1', user, {});

    expect(result.executed).toBe(false);
    expect(result.error).toContain('不允许保存结果');
    expect(result.error).not.toBe('试运行环境不允许保存结果');
    expect(result.result).toBeUndefined();
  });

  it('同一用户同一工具并发第二次被拒，第一次结束后释放锁', async () => {
    const { registry, service, toolRepo } = createTrialService();
    toolRepo.findOne.mockResolvedValue(readToolRow('search_metrics'));
    let resolveFirst: () => void = () => undefined;
    const firstGate = new Promise<void>((resolve) => {
      resolveFirst = resolve;
    });
    const execute = jest.fn(async () => {
      await firstGate;
      return { ok: true };
    });
    registry.buildOne.mockReturnValue({
      execute,
      inputSchema: z.object({}),
    });

    const first = service.runById('t1', user, {});
    // 等第一次拿到进程内锁
    await new Promise((resolve) => setTimeout(resolve, 0));

    await expect(service.runById('t1', user, {})).rejects.toBeInstanceOf(
      ConflictException,
    );

    resolveFirst();
    await first;
    // 锁已释放，再次可以进入
    await expect(service.runById('t1', user, {})).resolves.toMatchObject({
      executed: true,
    });
  });

  it('工具不存在返回 404', async () => {
    const { service, toolRepo } = createTrialService();
    toolRepo.findOne.mockResolvedValue(null);

    await expect(service.runById('missing', user, {})).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});

describe('toolReferenceService 引用反查', () => {
  it('只返回 tool_keys 包含该工具 key 的定义，并按 key、version 排序映射', async () => {
    const toolRepo = { findOne: jest.fn() };
    const definitionRepo = { createQueryBuilder: jest.fn() };
    const service = new ToolReferenceService(
      toolRepo as never,
      definitionRepo as never,
    );
    toolRepo.findOne.mockResolvedValue({ id: 't1', key: 'query_metric' });

    const qb: Record<string, jest.Mock> = {
      addOrderBy: jest.fn().mockReturnThis(),
      getMany: jest.fn().mockResolvedValue([
        {
          id: 'd1',
          key: 'sales',
          name: '销售助手',
          status: 'published',
          toolKeys: ['query_metric'],
          version: 2,
        },
        {
          id: 'd2',
          key: 'hr',
          name: '人事助手',
          status: 'draft',
          toolKeys: ['query_metric', 'search_knowledge'],
          version: 1,
        },
      ]),
      orderBy: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
    };
    definitionRepo.createQueryBuilder.mockReturnValue(qb);

    const items = await service.listByToolId('t1');

    expect(qb.where).toHaveBeenCalledWith(
      expect.stringContaining('tool_keys @>'),
      { json: JSON.stringify(['query_metric']) },
    );
    expect(qb.orderBy).toHaveBeenCalledWith('definition.key', 'ASC');
    expect(qb.addOrderBy).toHaveBeenCalledWith('definition.version', 'ASC');
    expect(items).toEqual([
      {
        id: 'd1',
        key: 'sales',
        name: '销售助手',
        status: 'published',
        version: 2,
      },
      { id: 'd2', key: 'hr', name: '人事助手', status: 'draft', version: 1 },
    ]);
  });

  it('工具不存在返回 404', async () => {
    const toolRepo = { findOne: jest.fn() };
    const definitionRepo = { createQueryBuilder: jest.fn() };
    const service = new ToolReferenceService(
      toolRepo as never,
      definitionRepo as never,
    );
    toolRepo.findOne.mockResolvedValue(null);

    await expect(service.listByToolId('missing')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
