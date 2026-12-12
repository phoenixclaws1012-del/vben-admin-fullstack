import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';

import { PERMISSIONS_KEY } from '../../../common/decorators';
import { UpdateMetricDto } from '../dto/config.dto';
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

describe('agentConfigController 数据接入路由', () => {
  const proto = AgentConfigController.prototype as unknown as Record<
    string,
    object
  >;

  it('取数表元数据绑定 GET metric/tables 与 Metric:List', () => {
    const handler = proto.listMetricTables;

    expect(Reflect.getMetadata(PATH_METADATA, handler)).toBe('metric/tables');
    expect(Reflect.getMetadata(METHOD_METADATA, handler)).toBe(
      RequestMethod.GET,
    );
    expect(Reflect.getMetadata(PERMISSIONS_KEY, handler)).toEqual([
      'Agent:Metric:List',
    ]);
  });

  it('指标运行概况绑定 GET metric/usage 与 Metric:List', () => {
    const handler = proto.metricUsage;

    expect(Reflect.getMetadata(PATH_METADATA, handler)).toBe('metric/usage');
    expect(Reflect.getMetadata(METHOD_METADATA, handler)).toBe(
      RequestMethod.GET,
    );
    expect(Reflect.getMetadata(PERMISSIONS_KEY, handler)).toEqual([
      'Agent:Metric:List',
    ]);
  });

  it('指标版本历史绑定 GET metric/:id/revisions 与 Metric:List', () => {
    const handler = proto.listMetricRevisions;

    expect(Reflect.getMetadata(PATH_METADATA, handler)).toBe(
      'metric/:id/revisions',
    );
    expect(Reflect.getMetadata(METHOD_METADATA, handler)).toBe(
      RequestMethod.GET,
    );
    expect(Reflect.getMetadata(PERMISSIONS_KEY, handler)).toEqual([
      'Agent:Metric:List',
    ]);
  });

  it('指标回滚绑定 POST metric/:id/rollback 与 Metric:Edit', () => {
    const handler = proto.rollbackMetric;

    expect(Reflect.getMetadata(PATH_METADATA, handler)).toBe(
      'metric/:id/rollback',
    );
    expect(Reflect.getMetadata(METHOD_METADATA, handler)).toBe(
      RequestMethod.POST,
    );
    expect(Reflect.getMetadata(PERMISSIONS_KEY, handler)).toEqual([
      'Agent:Metric:Edit',
    ]);
  });

  it('yAML 导出绑定 GET metric/export/yaml 与 Metric:List', () => {
    const handler = proto.exportMetricYaml;

    expect(Reflect.getMetadata(PATH_METADATA, handler)).toBe(
      'metric/export/yaml',
    );
    expect(Reflect.getMetadata(METHOD_METADATA, handler)).toBe(
      RequestMethod.GET,
    );
    expect(Reflect.getMetadata(PERMISSIONS_KEY, handler)).toEqual([
      'Agent:Metric:List',
    ]);
  });

  it('yAML 导入绑定 POST metric/import 与 Metric:Edit', () => {
    const handler = proto.importMetricYaml;

    expect(Reflect.getMetadata(PATH_METADATA, handler)).toBe('metric/import');
    expect(Reflect.getMetadata(METHOD_METADATA, handler)).toBe(
      RequestMethod.POST,
    );
    expect(Reflect.getMetadata(PERMISSIONS_KEY, handler)).toEqual([
      'Agent:Metric:Edit',
    ]);
  });

  it('调用看板绑定 GET metric/usage/dashboard 与 Metric:List', () => {
    const handler = proto.metricUsageDashboard;

    expect(Reflect.getMetadata(PATH_METADATA, handler)).toBe(
      'metric/usage/dashboard',
    );
    expect(Reflect.getMetadata(METHOD_METADATA, handler)).toBe(
      RequestMethod.GET,
    );
    expect(Reflect.getMetadata(PERMISSIONS_KEY, handler)).toEqual([
      'Agent:Metric:List',
    ]);
  });

  it('按指标生成评测绑定 POST metric/:id/eval-cases 与 Definition:Edit', () => {
    const handler = proto.generateMetricEvalCases;

    expect(Reflect.getMetadata(PATH_METADATA, handler)).toBe(
      'metric/:id/eval-cases',
    );
    expect(Reflect.getMetadata(METHOD_METADATA, handler)).toBe(
      RequestMethod.POST,
    );
    expect(Reflect.getMetadata(PERMISSIONS_KEY, handler)).toEqual([
      'Agent:Definition:Edit',
    ]);
  });
});

describe('agentConfigController 指标局部更新', () => {
  const handler = Object.getOwnPropertyDescriptor(
    AgentConfigController.prototype,
    'updateMetric',
  )?.value as (
    this: unknown,
    id: string,
    body: UpdateMetricDto,
    request: unknown,
  ) => Promise<unknown>;

  const existing = {
    aggregation: 'count',
    dimensions: ['dept_id'],
    expression: 'COUNT(*)',
    filters: [],
    key: 'login_fail',
    measure: '*',
    name: '登录失败次数',
    sourceTable: 'sys_login_log',
    status: 0,
    synonyms: ['登录失败'],
    timeField: 'login_time',
    unit: '次',
  };

  it('仅传 status 时按 id 合并旧值，避免要求前端回传全量字段', async () => {
    const metrics = {
      findById: jest.fn().mockResolvedValue(existing),
      upsert: jest.fn().mockResolvedValue(existing),
    };
    await handler.call({ metrics }, 'metric-1', { status: 1 }, { headers: {} });
    expect(metrics.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        key: 'login_fail',
        name: '登录失败次数',
        sourceTable: 'sys_login_log',
        status: 1,
        timeField: 'login_time',
      }),
      expect.any(Object),
    );
  });

  it('拒绝通过更新接口修改指标 key', async () => {
    const metrics = {
      findById: jest.fn().mockResolvedValue(existing),
      upsert: jest.fn(),
    };
    await expect(
      handler.call(
        { metrics },
        'metric-1',
        { key: 'other_key' },
        { headers: {} },
      ),
    ).rejects.toThrow('指标 key 不允许修改');
    expect(metrics.upsert).not.toHaveBeenCalled();
  });
});
