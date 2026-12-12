import { MetricInsightsService } from './metric-insights.service';

function createService() {
  const metrics = {
    find: jest.fn(async () => [
      {
        key: 'new_users',
        name: '新增用户数',
        sourceTable: 'sys_user',
        status: 1,
      },
      {
        key: 'disabled_users',
        name: '停用用户数',
        sourceTable: 'sys_user',
        status: 0,
      },
      {
        key: 'login_count',
        name: '登录次数',
        sourceTable: 'sys_login_log',
        status: 1,
      },
      {
        key: 'zero_metric',
        name: '零调用指标',
        sourceTable: 'sys_transfer_task',
        status: 1,
      },
    ]),
  };
  const readonlyQuery = {
    query: jest.fn(async () => [
      {
        column_name: 'id',
        data_type: 'uuid',
        is_nullable: 'NO',
        table_name: 'sys_user',
      },
      {
        column_name: 'create_time',
        data_type: 'timestamp with time zone',
        is_nullable: 'NO',
        table_name: 'sys_user',
      },
      {
        column_name: 'password',
        data_type: 'character varying',
        is_nullable: 'NO',
        table_name: 'sys_user',
      },
    ]),
  };
  const day = (offset: number) =>
    new Intl.DateTimeFormat('en-CA', {
      day: '2-digit',
      month: '2-digit',
      timeZone: 'Asia/Shanghai',
      year: 'numeric',
    }).format(new Date(Date.now() - offset * 24 * 60 * 60 * 1000));
  const audit = {
    countMetricQueries: jest.fn(
      async () =>
        new Map([
          ['login_count', 3],
          ['new_users', 8],
        ]),
    ),
    metricQueryDaily: jest.fn(async () => [
      { count: 6, date: day(1), key: 'new_users' },
      { count: 2, date: day(0), key: 'new_users' },
      { count: 2, date: day(0), key: 'login_count' },
    ]),
  };
  return new MetricInsightsService(
    metrics as never,
    readonlyQuery as never,
    audit as never,
  );
}

describe('metricInsightsService 数据表与运行概况', () => {
  it('只返回登记表，并带字段、维度与指标引用数', async () => {
    const service = createService();
    const tables = await service.listTables();
    const userTable = tables.find((table) => table.table === 'sys_user');

    expect(userTable).toMatchObject({
      enabledMetricCount: 1,
      label: '用户',
      metricCount: 2,
      minCellSize: 5,
      scope: 'owned',
    });
    expect(userTable?.columns).toEqual([
      { dataType: 'uuid', name: 'id', nullable: false },
      {
        dataType: 'timestamp with time zone',
        name: 'create_time',
        nullable: false,
      },
    ]);
    expect(userTable?.dimensions).toContain('dept_id');
  });

  it('运行概况按次数倒序返回，并带统计起点', async () => {
    const service = createService();
    const usage = await service.usage();

    expect(usage.items).toEqual([
      { count: 8, key: 'new_users' },
      { count: 3, key: 'login_count' },
    ]);
    expect(Number.isNaN(Date.parse(usage.since))).toBe(false);
  });
});

describe('metricInsightsService 调用看板', () => {
  it('补齐每日零值，返回总量、Top 与零调用指标', async () => {
    const service = createService();
    const dashboard = await service.dashboard(7);

    expect(dashboard.days).toBe(7);
    expect(dashboard.daily).toHaveLength(7);
    expect(dashboard.daily.reduce((sum, item) => sum + item.count, 0)).toBe(10);
    expect(dashboard.totalQueries).toBe(10);
    expect(dashboard.activeMetrics).toBe(2);
    expect(dashboard.enabledMetrics).toBe(3);
    expect(dashboard.zeroUsageMetrics).toBe(1);
    expect(dashboard.top[0]).toMatchObject({
      count: 8,
      key: 'new_users',
      name: '新增用户数',
    });
    expect(dashboard.zeroUsage).toEqual([
      { count: 0, key: 'zero_metric', name: '零调用指标', share: 0 },
    ]);
  });

  it('非法天数回退到 7 天', async () => {
    const service = createService();
    await expect(service.dashboard(90)).resolves.toMatchObject({ days: 7 });
  });
});
