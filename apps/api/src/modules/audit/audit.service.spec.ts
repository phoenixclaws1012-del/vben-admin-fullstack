import { createHash } from 'node:crypto';

import { AUDIT_ACTION, AUDIT_RESOURCE } from './audit-actions';
import { EMPTY_AUDIT_CONTEXT } from './audit-context';
import { AgentAuditService } from './audit.service';

/** 构造审计仓库 mock：create 透传，save / queryBuilder 由用例覆写 */
function createRepoMock() {
  return {
    create: jest.fn((entity: Record<string, unknown>) => entity),
    save: jest.fn(),
    createQueryBuilder: jest.fn(),
  };
}

const CONTEXT = {
  actorId: 'u-1',
  actorName: '管理员',
  ip: '127.0.0.1',
  requestId: 'req-1',
};

describe('agentAuditService 审计记录与脱敏', () => {
  it('记录动作、资源与请求上下文', async () => {
    const repo = createRepoMock();
    const service = new AgentAuditService(repo as any);

    await service.record({
      action: AUDIT_ACTION.DefinitionPublish,
      after: { name: '客服 Agent' },
      context: CONTEXT,
      resourceId: 'def-1',
      resourceKey: 'customer-service',
      resourceType: AUDIT_RESOURCE.Definition,
    });

    expect(repo.save).toHaveBeenCalledTimes(1);
    const entity = repo.save.mock.calls[0][0];
    expect(entity).toMatchObject({
      action: 'agent.definition.publish',
      actorId: 'u-1',
      actorName: '管理员',
      ip: '127.0.0.1',
      requestId: 'req-1',
      resourceId: 'def-1',
      resourceKey: 'customer-service',
      resourceType: 'definition',
    });
    expect(entity.after).toEqual({ name: '客服 Agent' });
  });

  it.each(Object.values(AUDIT_ACTION))(
    '动作 %s 原样透传到审计行',
    async (action) => {
      const repo = createRepoMock();
      const service = new AgentAuditService(repo as any);

      await service.record({
        action,
        context: EMPTY_AUDIT_CONTEXT,
        resourceType: AUDIT_RESOURCE.Definition,
      });

      expect(repo.save).toHaveBeenCalledTimes(1);
      expect(repo.save.mock.calls[0][0].action).toBe(action);
    },
  );

  it('prompt 只存长度 + 摘要，密钥掩码且明文不落库', async () => {
    const repo = createRepoMock();
    const service = new AgentAuditService(repo as any);
    const prompt = 'SECRET-PROMPT-1234567890 不能出现在审计表里';

    await service.record({
      action: AUDIT_ACTION.DefinitionCreate,
      after: {
        apiKey: 'sk-secret-plaintext',
        apiKeyCipher: 'encrypted-cipher-value',
        name: 'x',
        prompt,
        systemPrompt: prompt,
      },
      context: CONTEXT,
      resourceType: AUDIT_RESOURCE.Definition,
    });

    const entity = repo.save.mock.calls[0][0];
    const after = entity.after;

    // systemPrompt / prompt 替换为长度 + sha256 摘要
    expect(after.systemPrompt).toEqual({
      digest: createHash('sha256').update(prompt).digest('hex').slice(0, 16),
      length: prompt.length,
    });
    expect(after.prompt).toEqual(after.systemPrompt);

    // 密钥掩码
    expect(after.apiKey).toBe('****');
    expect(after.apiKeyCipher).toBe('****');

    // 序列化结果里不允许出现 prompt 原文、密钥明文或密文
    const serialized = JSON.stringify(entity);
    expect(serialized).not.toContain(prompt);
    expect(serialized).not.toContain('sk-secret-plaintext');
    expect(serialized).not.toContain('encrypted-cipher-value');
  });

  it('无变化字段两侧都记空对象，有变化只存 diff', async () => {
    const repo = createRepoMock();
    const service = new AgentAuditService(repo as any);

    await service.record({
      action: AUDIT_ACTION.DefinitionUpdate,
      after: { a: 1, b: 2 },
      before: { a: 1, b: 2 },
      context: CONTEXT,
      resourceType: AUDIT_RESOURCE.Definition,
    });
    let entity = repo.save.mock.calls[0][0];
    expect(entity.before).toEqual({});
    expect(entity.after).toEqual({});

    await service.record({
      action: AUDIT_ACTION.DefinitionUpdate,
      after: { a: 2, b: 3 },
      before: { a: 1, b: 2 },
      context: CONTEXT,
      resourceType: AUDIT_RESOURCE.Definition,
    });
    entity = repo.save.mock.calls[1][0];
    expect(entity.before).toEqual({ a: 1, b: 2 });
    expect(entity.after).toEqual({ a: 2, b: 3 });
  });

  it('审计写入失败不阻断业务：异常被吞掉，record 照常 resolve', async () => {
    const repo = createRepoMock();
    repo.save.mockRejectedValue(new Error('db down'));
    const service = new AgentAuditService(repo as any);

    await expect(
      service.record({
        action: AUDIT_ACTION.ModelDelete,
        context: CONTEXT,
        resourceType: AUDIT_RESOURCE.Model,
      }),
    ).resolves.toBeUndefined();
  });

  it('list 按资源类型、资源 key、操作人、动作与时间区间过滤', async () => {
    interface QbMock {
      addOrderBy: (...args: unknown[]) => QbMock;
      andWhere: (clause: string, params: Record<string, unknown>) => QbMock;
      getManyAndCount: jest.Mock;
      orderBy: (...args: unknown[]) => QbMock;
      skip: (...args: unknown[]) => QbMock;
      take: (...args: unknown[]) => QbMock;
    }
    const where: string[] = [];
    const params: Record<string, unknown> = {};
    const qb: QbMock = {
      addOrderBy: () => qb,
      andWhere: (clause: string, p: Record<string, unknown>) => {
        where.push(clause);
        Object.assign(params, p);
        return qb;
      },
      getManyAndCount: jest.fn().mockResolvedValue([[], 0]),
      orderBy: () => qb,
      skip: () => qb,
      take: () => qb,
    };
    const repo = createRepoMock();
    repo.createQueryBuilder.mockReturnValue(qb);
    const service = new AgentAuditService(repo as any);

    const result = await service.list({
      action: 'agent.model.test',
      actorId: 'u-1',
      endTime: '2026-12-11T23:59:59Z',
      page: 1,
      pageSize: 20,
      resourceKey: 'model-a',
      resourceType: 'model',
      startTime: '2026-12-11T00:00:00Z',
    });

    expect(result).toEqual({ items: [], total: 0 });
    expect(where).toEqual(
      expect.arrayContaining([
        'audit.resource_type = :resourceType',
        'audit.resource_key ILIKE :resourceKey',
        'audit.actor_id = :actorId',
        'audit.action = :action',
        'audit.created_at >= :startTime',
        'audit.created_at <= :endTime',
      ]),
    );
    expect(params).toMatchObject({
      action: 'agent.model.test',
      actorId: 'u-1',
      resourceKey: '%model-a%',
      resourceType: 'model',
    });
    expect(qb.getManyAndCount).toHaveBeenCalledTimes(1);
  });
});
