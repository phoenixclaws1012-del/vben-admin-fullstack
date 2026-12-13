import { MetricCatalogService } from './metric-catalog.service';

type MetricRow = {
  [key: string]: unknown;
};

function metric(overrides: Partial<MetricRow> = {}): MetricRow {
  return {
    aggregation: 'count',
    dimensions: ['dept_id'],
    expression: 'COUNT(*)',
    filters: [],
    id: 'metric-1',
    key: 'new_users',
    measure: '*',
    name: '新增用户数',
    sourceTable: 'sys_user',
    status: 1,
    synonyms: [],
    timeField: 'create_time',
    unit: '人',
    version: 1,
    ...overrides,
  };
}

function createService() {
  const repo = {
    create: jest.fn((value: unknown) => value),
    findOne: jest.fn(async () => null as MetricRow | null),
    save: jest.fn(async (value: unknown) => value),
  };
  const revisions = {
    create: jest.fn((value: unknown) => value),
    find: jest.fn(async () => [] as MetricRow[]),
    findOne: jest.fn(async () => null as MetricRow | null),
    save: jest.fn(async (value: unknown) => value),
  };
  const validation = { validate: jest.fn(async () => undefined) };
  const audit = { record: jest.fn(async () => undefined) };
  const service = new MetricCatalogService(
    repo as never,
    revisions as never,
    validation as never,
    audit as never,
  );
  return { audit, repo, revisions, service, validation };
}

describe('metricCatalogService 版本与回滚', () => {
  it('新增指标写入 v1 与 create 快照', async () => {
    const { repo, revisions, service } = createService();
    repo.findOne.mockResolvedValue(null);

    const saved = await service.upsert({
      key: 'new_users',
      name: '新增用户数',
      sourceTable: 'sys_user',
      timeField: 'create_time',
    });

    expect(saved.version).toBe(1);
    expect(revisions.save).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'create',
        snapshot: expect.objectContaining({ key: 'new_users' }),
        version: 1,
      }),
    );
  });

  it('更新指标版本递增，并追加 update 快照', async () => {
    const { repo, revisions, service } = createService();
    const existing = metric();
    repo.findOne.mockResolvedValue(existing);
    repo.save.mockImplementation(async (value: unknown) => value);

    await service.upsert({ key: 'new_users', name: '新增账号数' });

    expect(existing.version).toBe(2);
    expect(revisions.save).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'update',
        changeNote: null,
        version: 2,
      }),
    );
  });

  it('回滚复制目标快照并生成新版本，不覆盖历史', async () => {
    const { repo, revisions, service } = createService();
    const existing = metric({ name: '当前名称', version: 2 });
    repo.findOne.mockResolvedValue(existing);
    repo.save.mockImplementation(async (value: unknown) => value);
    revisions.findOne.mockResolvedValue({
      snapshot: metric({ name: '旧名称', status: 0, version: 1 }),
      version: 1,
    });

    const saved = await service.rollback('metric-1', 1, undefined, '回滚验证');

    expect(saved.version).toBe(3);
    expect(saved.name).toBe('旧名称');
    expect(saved.status).toBe(0);
    expect(revisions.save).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'rollback',
        changeNote: '回滚验证',
        sourceVersion: 1,
        version: 3,
      }),
    );
  });

  it('版本列表按倒序返回，并标出相对上一版变化的字段', async () => {
    const { repo, revisions, service } = createService();
    repo.findOne.mockResolvedValue(metric());
    revisions.find.mockResolvedValue([
      { createdAt: new Date('2026-12-01'), snapshot: metric(), version: 1 },
      {
        createdAt: new Date('2026-12-02'),
        snapshot: metric({ name: '新名称' }),
        version: 2,
      },
    ]);

    const items = await service.listRevisions('metric-1');

    expect(items[0]?.version).toBe(2);
    expect(items[0]?.changedFields).toContain('name');
    expect(items[0]?.diffFromCurrent).toContain('name');
    expect(items[1]?.diffFromCurrent).toEqual([]);
    expect(items[1]?.changedFields).toEqual(
      expect.arrayContaining(['key', 'sourceTable']),
    );
  });
});
