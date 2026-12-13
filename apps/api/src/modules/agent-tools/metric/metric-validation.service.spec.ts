import type { MetricDefinitionEntity } from '../../agent/entities/metric-definition.entity';

import {
  InternalServerErrorException,
  UnprocessableEntityException,
} from '@nestjs/common';

import { MetricCatalogService } from './metric-catalog.service';
import { MetricValidationService } from './metric-validation.service';

/** 合法草稿骨架 */
function draft(
  overrides: Partial<MetricDefinitionEntity> = {},
): Partial<MetricDefinitionEntity> & { key: string } {
  return {
    dimensions: ['dept_id'],
    expression: 'COUNT(*)',
    key: 'new_users',
    name: '新增用户数',
    sourceTable: 'sys_user',
    timeField: 'create_time',
    ...overrides,
  };
}

function createValidation(
  options: {
    columns?: string[];
    queryFail?: boolean;
    tableExists?: boolean;
  } = {},
) {
  const readonlyQuery = {
    query: jest.fn(async (sql: string) => {
      if (options.queryFail) throw new Error('readonly pool down');
      if (sql.includes('information_schema.tables')) {
        return [{ exists: options.tableExists ?? true }];
      }
      const columns = options.columns ?? ['create_time', 'dept_id', 'username'];
      return columns.map((column_name) => ({ column_name }));
    }),
  };
  const validation = new MetricValidationService(readonlyQuery as never);
  return { readonlyQuery, validation };
}

describe('metricValidationService 保存期校验', () => {
  it('合法草稿通过校验', async () => {
    const { validation } = createValidation();
    await expect(validation.validate(draft())).resolves.toBeUndefined();
  });

  it('非法表达式拦成 422，问题定位到 expression 字段', async () => {
    const { validation } = createValidation();

    const error = await validation
      .validate(draft({ expression: 'DELETE FROM sys_user' }))
      .catch((error_: unknown) => error_);

    expect(error).toBeInstanceOf(UnprocessableEntityException);
    const response = (error as UnprocessableEntityException).getResponse() as {
      details: { issues: { field: string }[] };
    };
    expect(response.details.issues).toContainEqual(
      expect.objectContaining({ field: 'expression' }),
    );
  });

  it('时间字段在表里不存在时拦成 422，问题定位到 timeField', async () => {
    const { validation } = createValidation({
      columns: ['dept_id', 'username'],
    });

    const error = await validation
      .validate(draft())
      .catch((error_: unknown) => error_);

    expect(error).toBeInstanceOf(UnprocessableEntityException);
    const issues = (error as UnprocessableEntityException).getResponse() as {
      details: { issues: { field: string }[] };
    };
    expect(issues.details.issues).toContainEqual(
      expect.objectContaining({ field: 'timeField' }),
    );
  });

  it('维度列在表里不存在时拦成 422，问题定位到 dimensions', async () => {
    const { validation } = createValidation({
      columns: ['create_time', 'username'],
    });

    const error = await validation
      .validate(draft())
      .catch((error_: unknown) => error_);

    expect(error).toBeInstanceOf(UnprocessableEntityException);
    const issues = (error as UnprocessableEntityException).getResponse() as {
      details: { issues: { field: string }[] };
    };
    expect(issues.details.issues).toContainEqual(
      expect.objectContaining({ field: 'dimensions' }),
    );
  });

  it('取数表不在 information_schema.tables 时拦成 422', async () => {
    const { validation } = createValidation({ tableExists: false });

    const error = await validation
      .validate(draft())
      .catch((error_: unknown) => error_);

    expect(error).toBeInstanceOf(UnprocessableEntityException);
    const issues = (error as UnprocessableEntityException).getResponse() as {
      details: { issues: { field: string }[] };
    };
    expect(issues.details.issues).toContainEqual(
      expect.objectContaining({ field: 'sourceTable' }),
    );
  });

  it('多项问题一次性收集返回，而不是遇到第一个就中断', async () => {
    const { validation } = createValidation({ columns: ['username'] });

    const error = await validation
      .validate(
        draft({
          expression: 'DROP TABLE x',
          timeField: 'missing_col',
        }),
      )
      .catch((error_: unknown) => error_);

    expect(error).toBeInstanceOf(UnprocessableEntityException);
    const issues = (error as UnprocessableEntityException).getResponse() as {
      details: { issues: { field: string }[] };
    };
    const fields = issues.details.issues.map((item) => item.field);
    expect(fields).toContain('expression');
    expect(fields).toContain('timeField');
    expect(issues.details.issues.length).toBeGreaterThanOrEqual(2);
  });

  it('校验查询自身失败抛 500，不与配置不通过（422）混淆', async () => {
    const { validation } = createValidation({ queryFail: true });

    await expect(validation.validate(draft())).rejects.toBeInstanceOf(
      InternalServerErrorException,
    );
  });

  it('结构化口径：度量列与过滤列存在时通过', async () => {
    const { validation } = createValidation({
      columns: ['create_time', 'dept_id', 'id', 'status', 'username'],
    });

    await expect(
      validation.validate(
        draft({
          aggregation: 'count_distinct',
          expression: '',
          filters: [{ column: 'status', op: 'eq', value: 0 }],
          measure: 'id',
        }),
      ),
    ).resolves.toBeUndefined();
  });

  it('结构化口径：度量列不存在时定位到 measure', async () => {
    const { validation } = createValidation({
      columns: ['create_time', 'dept_id', 'username'],
    });

    const error = await validation
      .validate(
        draft({ aggregation: 'sum', expression: '', measure: 'amount' }),
      )
      .catch((error_: unknown) => error_);

    expect(error).toBeInstanceOf(UnprocessableEntityException);
    const response = (error as UnprocessableEntityException).getResponse() as {
      details: { issues: { field: string; message: string }[] };
    };
    expect(response.details.issues).toContainEqual(
      expect.objectContaining({ field: 'measure' }),
    );
  });

  it('结构化口径：过滤列不存在或操作符非法时定位到 filters', async () => {
    const { validation } = createValidation({
      columns: ['create_time', 'dept_id', 'id', 'username'],
    });

    const error = await validation
      .validate(
        draft({
          aggregation: 'count',
          expression: '',
          filters: [
            { column: 'missing', op: 'eq', value: 0 },
            // @ts-expect-error 故意传非法操作符
            { column: 'id', op: 'like', value: 'x' },
          ],
          measure: '*',
        }),
      )
      .catch((error_: unknown) => error_);

    const response = (error as UnprocessableEntityException).getResponse() as {
      details: { issues: { field: string; message: string }[] };
    };
    const filterIssues = response.details.issues.filter(
      (item) => item.field === 'filters',
    );
    expect(filterIssues.length).toBeGreaterThanOrEqual(2);
  });

  it('custom 口径携带过滤条件时拒绝', async () => {
    const { validation } = createValidation();

    const error = await validation
      .validate(
        draft({
          aggregation: 'custom',
          filters: [{ column: 'status', op: 'eq', value: 0 }],
        }),
      )
      .catch((error_: unknown) => error_);

    const response = (error as UnprocessableEntityException).getResponse() as {
      details: { issues: { field: string }[] };
    };
    expect(response.details.issues).toContainEqual(
      expect.objectContaining({ field: 'filters' }),
    );
  });
});

describe('log 分支维度校验：按解析后的表分别比对元数据', () => {
  /**
   * log 分支解析规则：
   * - dept_id → u."dept_id"（关联的 sys_user）
   * - username → t."username"（取数表 sys_login_log / sys_log）
   * 元数据必须按别名分别查 information_schema，不能一律拿取数表去查。
   */
  function createLogValidation(
    options: {
      loginLogColumns?: string[];
      userColumns?: string[];
    } = {},
  ) {
    const loginLogColumns = options.loginLogColumns ?? [
      'login_time',
      'username',
    ];
    const userColumns = options.userColumns ?? [
      'create_time',
      'dept_id',
      'username',
    ];
    const query = jest.fn(async (sql: string, params: unknown[]) => {
      const table = typeof params[0] === 'string' ? params[0] : '';
      if (sql.includes('information_schema.tables')) return [{ exists: true }];
      const columns = table === 'sys_user' ? userColumns : loginLogColumns;
      return columns.map((column_name) => ({ column_name }));
    });
    const validation = new MetricValidationService({ query } as never);
    return { query, validation };
  }

  function logDraft(overrides: Record<string, unknown> = {}) {
    return draft({
      dimensions: ['username', 'dept_id'],
      sourceTable: 'sys_login_log',
      timeField: 'login_time',
      ...overrides,
    });
  }

  it('sys_login_log + dept_id：sys_user 有 dept_id 时通过校验', async () => {
    const { validation } = createLogValidation();
    await expect(validation.validate(logDraft())).resolves.toBeUndefined();
  });

  it('sys_login_log + dept_id：sys_user 没有 dept_id 时报 dimensions 问题', async () => {
    const { validation } = createLogValidation({
      userColumns: ['create_time', 'username'],
    });

    const error = await validation
      .validate(logDraft())
      .catch((error_: unknown) => error_);

    expect(error).toBeInstanceOf(UnprocessableEntityException);
    const issues = (error as UnprocessableEntityException).getResponse() as {
      details: { issues: { field: string; message: string }[] };
    };
    const dimensionIssues = issues.details.issues.filter(
      (item) => item.field === 'dimensions',
    );
    expect(dimensionIssues).toHaveLength(1);
    expect(dimensionIssues[0]?.message).toContain('dept_id');
  });

  it('username 解析到取数表：取数表缺 username 时即使 sys_user 有也报问题', async () => {
    const { validation } = createLogValidation({
      loginLogColumns: ['login_time'],
      userColumns: ['create_time', 'dept_id', 'username'],
    });

    const error = await validation
      .validate(logDraft())
      .catch((error_: unknown) => error_);

    expect(error).toBeInstanceOf(UnprocessableEntityException);
    const issues = (error as UnprocessableEntityException).getResponse() as {
      details: { issues: { field: string; message: string }[] };
    };
    const dimensionIssues = issues.details.issues.filter(
      (item) => item.field === 'dimensions',
    );
    expect(dimensionIssues).toHaveLength(1);
    expect(dimensionIssues[0]?.message).toContain('username');
  });
});

describe('metricCatalogService.upsert 保存收口', () => {
  function createCatalog(validation: MetricValidationService) {
    const repo = {
      create: jest.fn((value: unknown) => value),
      findOne: jest.fn(async () => null),
      save: jest.fn(async (value: unknown) => value),
    };
    const revisions = {
      create: jest.fn((value: unknown) => value),
      save: jest.fn(async (value: unknown) => value),
    };
    const catalog = new MetricCatalogService(
      repo as never,
      revisions as never,
      validation,
    );
    return { catalog, repo };
  }

  it('校验不通过时不落库：save / create 都不调用', async () => {
    const { validation } = createValidation();
    const { catalog, repo } = createCatalog(validation);

    await expect(
      catalog.upsert(draft({ expression: 'DELETE FROM sys_user' })),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
    expect(repo.save).not.toHaveBeenCalled();
    expect(repo.create).not.toHaveBeenCalled();
  });

  it('校验通过后正常落库（新增走 create + save）', async () => {
    const { validation } = createValidation();
    const { catalog, repo } = createCatalog(validation);

    const saved = await catalog.upsert(draft());

    expect(repo.create).toHaveBeenCalled();
    expect(repo.save).toHaveBeenCalled();
    expect(saved.key).toBe('new_users');
  });

  it('结构化口径落库前编译表达式，过滤条件按结构化字段保存', async () => {
    const { validation } = createValidation({
      columns: ['create_time', 'dept_id', 'id', 'status', 'username'],
    });
    const { catalog } = createCatalog(validation);

    const saved = await catalog.upsert(
      draft({
        aggregation: 'count',
        expression: '',
        filters: [{ column: 'status', op: 'eq', value: 0 }],
        measure: '*',
      }),
    );

    expect(saved.expression).toBe('COUNT(*)');
    expect(saved.aggregation).toBe('count');
    expect(saved.filters).toEqual([{ column: 'status', op: 'eq', value: 0 }]);
  });
});
