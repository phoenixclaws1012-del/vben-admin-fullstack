import { ConfigAdminService } from './config-admin.service';

function createService() {
  const repo = {
    create: jest.fn((value) => value),
    createQueryBuilder: jest.fn(),
    findOne: jest.fn(),
    remove: jest.fn(),
    save: jest.fn((value) =>
      Promise.resolve({ updateTime: new Date(), ...value, id: 'c1' }),
    ),
  };
  const cache = { invalidate: jest.fn().mockResolvedValue(undefined) };
  const logs = { write: jest.fn().mockResolvedValue(undefined) };
  const config = {
    assertPasswordStrength: jest.fn().mockResolvedValue(undefined),
  };
  const service = new ConfigAdminService(
    repo as any,
    cache as any,
    logs as any,
    config as any,
  );
  return { cache, config, logs, repo, service };
}

const operator = { id: 'u1', name: '管理员' } as any;

describe('configAdminService', () => {
  it('创建参数时写变更记录并失效缓存', async () => {
    const { cache, logs, repo, service } = createService();
    repo.findOne.mockResolvedValue(null);

    const item = await service.create(
      {
        category: 'basic',
        configKey: ' demo.key ',
        configValue: 'hello',
        valueType: 'string',
      } as any,
      operator,
      '127.0.0.1',
    );

    expect(item.configKey).toBe('demo.key');
    expect(item.hasValue).toBe(true);
    expect(logs.write).toHaveBeenCalledWith(
      expect.objectContaining({ configKey: 'demo.key' }),
      'create',
      null,
      'hello',
      operator,
      '127.0.0.1',
    );
    expect(cache.invalidate).toHaveBeenCalled();
  });

  it('配置键重复时拒绝创建', async () => {
    const { repo, service } = createService();
    repo.findOne.mockResolvedValue({ id: 'exists' });

    await expect(
      service.create({ configKey: 'demo.key', valueType: 'string' } as any),
    ).rejects.toThrow('配置键已存在');
    expect(repo.save).not.toHaveBeenCalled();
  });

  it('内置参数禁止删除', async () => {
    const { repo, service } = createService();
    repo.findOne.mockResolvedValue({ id: 'c1', isBuiltin: true });

    await expect(service.remove('c1')).rejects.toThrow('内置参数不允许删除');
    expect(repo.remove).not.toHaveBeenCalled();
  });

  it('更新敏感值留空时保持原值不变', async () => {
    const { logs, repo, service } = createService();
    repo.findOne.mockResolvedValue({
      configKey: 'user.initPassword.value',
      configValue: '',
      id: 'c1',
      isEncrypted: true,
      isSecret: true,
      updateTime: new Date(),
      valueType: 'secret',
    });

    await service.update('c1', { configValue: '' }, operator);

    const saved = repo.save.mock.calls[0]?.[0];
    expect(saved.configValue).toBe('');
    expect(saved.isEncrypted).toBe(true);
    expect(logs.write).toHaveBeenCalledWith(
      expect.anything(),
      'update',
      '',
      '',
      operator,
      undefined,
    );
  });

  it('非敏感参数明文返回，敏感参数打码', async () => {
    const { repo, service } = createService();
    repo.findOne.mockResolvedValue({
      configKey: 'user.initPassword.value',
      configValue: 'legacy-plain',
      id: 'c1',
      isEncrypted: false,
      isSecret: true,
      valueType: 'secret',
    });
    const secret = await service.revealSecret('c1');
    expect(secret).toEqual({ configValue: 'legacy-plain' });

    repo.findOne.mockResolvedValue({
      configKey: 'x',
      configValue: '',
      id: 'c2',
      isSecret: false,
      valueType: 'string',
    });
    await expect(service.revealSecret('c2')).rejects.toThrow(
      '该参数不是敏感值',
    );
  });
});
