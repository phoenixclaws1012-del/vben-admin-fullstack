import type { MetricDefinitionEntity } from '../agent-core/entities/metric-definition.entity';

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
    scopeTag: 'user',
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
});

describe('metricCatalogService.upsert 保存收口', () => {
  function createCatalog(validation: MetricValidationService) {
    const repo = {
      create: jest.fn((value: unknown) => value),
      findOne: jest.fn(async () => null),
      save: jest.fn(async (value: unknown) => value),
    };
    const catalog = new MetricCatalogService(repo as never, validation);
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
});
