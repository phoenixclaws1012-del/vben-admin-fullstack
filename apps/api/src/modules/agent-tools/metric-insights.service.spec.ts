import { MetricInsightsService } from './metric-insights.service';

describe('metricInsightsService 数据表与运行概况', () => {
  function createService() {
    const metrics = {
      find: jest.fn(async () => [
        { key: 'new_users', sourceTable: 'sys_user', status: 1 },
        { key: 'disabled_users', sourceTable: 'sys_user', status: 0 },
        { key: 'login_count', sourceTable: 'sys_login_log', status: 1 },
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
    const audit = {
      countMetricQueries: jest.fn(
        async () =>
          new Map([
            ['login_count', 3],
            ['new_users', 8],
          ]),
      ),
    };
    return new MetricInsightsService(
      metrics as never,
      readonlyQuery as never,
      audit as never,
    );
  }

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
