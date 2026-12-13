import { BadRequestException } from '@nestjs/common';

import { MetricYamlService } from './metric-yaml.service';

const validYaml = `version: 1
metrics:
  - key: new_users
    name: 新增用户数
    sourceTable: sys_user
    timeField: create_time
    aggregation: count
    measure: "*"
    dimensions: [dept_id]
    synonyms: [新增用户]
    filters: []
    status: 0
    unit: 人
`;

function createService(options: { existing?: boolean } = {}) {
  const catalog = {
    importMany: jest.fn(async () => ({ created: 1, skipped: 0, updated: 0 })),
    listAll: jest.fn(async () => [
      {
        ...{
          aggregation: 'count',
          dimensions: ['dept_id'],
          expression: 'COUNT(*)',
          filters: [],
          key: 'new_users',
          measure: '*',
          name: '新增用户数',
          sourceTable: 'sys_user',
          status: 1,
          synonyms: [],
          timeField: 'create_time',
          unit: '人',
        },
        ...(options.existing ? {} : { key: 'other_metric' }),
      },
    ]),
  };
  const validation = { validate: jest.fn(async () => undefined) };
  const service = new MetricYamlService(catalog as never, validation as never);
  return { catalog, service, validation };
}

describe('metricYamlService 导入导出', () => {
  it('导出包含版本、指标和操作提示，且不输出范围策略', async () => {
    const { service } = createService();

    const file = await service.exportYaml();

    expect(file.count).toBe(1);
    expect(file.filename).toMatch(/^agent-metrics-\d{8}-\d{4}\.yaml$/);
    expect(file.content).toContain('metrics:');
    expect(file.content).toContain('key: other_metric');
    expect(file.content).not.toContain('scope:');
  });

  it('dryRun 只校验不写入', async () => {
    const { catalog, service } = createService();

    const result = await service.importYaml(validYaml, undefined, {
      dryRun: true,
      overwrite: false,
    });

    expect(result).toMatchObject({ created: 1, dryRun: true });
    expect(catalog.importMany).not.toHaveBeenCalled();
  });

  it('同名指标未勾选覆盖时返回问题，不写入', async () => {
    const { catalog, service } = createService({ existing: true });

    const result = await service.importYaml(validYaml, undefined, {
      dryRun: false,
      overwrite: false,
    });

    expect(result.issues).toContainEqual(
      expect.objectContaining({ key: 'new_users' }),
    );
    expect(catalog.importMany).not.toHaveBeenCalled();
  });

  it('确认覆盖后整批写入', async () => {
    const { catalog, service } = createService({ existing: true });

    await service.importYaml(validYaml, undefined, {
      dryRun: false,
      overwrite: true,
    });

    expect(catalog.importMany).toHaveBeenCalledWith(
      [expect.objectContaining({ key: 'new_users', sourceTable: 'sys_user' })],
      undefined,
      true,
    );
  });

  it('结构错误转 400，不进入逐项校验', async () => {
    const { service } = createService();

    await expect(
      service.importYaml('version: 1\nmetrics: nope', undefined, {
        dryRun: true,
        overwrite: false,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
