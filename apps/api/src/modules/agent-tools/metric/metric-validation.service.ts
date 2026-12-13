import type { MetricDefinitionEntity } from '../../agent/entities/metric-definition.entity';
import type { TableScopePolicy } from './metric-scope-policy';

import {
  Injectable,
  InternalServerErrorException,
  UnprocessableEntityException,
} from '@nestjs/common';

import { ReadonlyQueryService } from '../readonly-query.service';
import {
  compileMetricExpression,
  compileMetricFilters,
  STRUCTURED_AGGREGATIONS,
} from './metric-expression';
import { policyFor } from './metric-scope-policy';
import { resolveDimensionColumn } from './metric-scope-sql';
import {
  assertAnalyzableColumn,
  assertSafeExpression,
  assertSafeTable,
} from './metric-sql.guard';

/** 指标草稿（新增 / 更新入参） */
type MetricDraft = Partial<MetricDefinitionEntity> & { key: string };

/** 过滤操作符白名单 */
const FILTER_OPS = new Set([
  'eq',
  'gt',
  'gte',
  'in',
  'is_null',
  'lt',
  'lte',
  'neq',
  'not_null',
]);

/** 单次最多过滤条件数 */
const MAX_FILTERS = 5;

/** 单次 in 最多取值数 */
const MAX_IN_VALUES = 20;

/** 一条未通过的校验问题 */
export interface MetricValidationIssue {
  /** 对应指标字段 */
  field: string;
  /** 人话说明 */
  message: string;
}

/** 维度解析后的别名与列名 */
interface ResolvedDimension {
  alias: 't' | 'u';
  column: string;
  dimension: string;
}

/** 日志表关联的用户表固定别名 */
const JOINED_USER_TABLE = 'sys_user';

/**
 * 指标保存期校验。
 *
 * 白名单层（表达式 / 表 / 列名规则）不查库直接收集；表与列是否真实存在
 * 走只读池的 `information_schema`。所有问题一次性收集后以 422 返回，
 * 任何一项不合法都不落库。校验查询自身失败属于 500，不与配置问题混淆。
 */
@Injectable()
export class MetricValidationService {
  constructor(private readonly readonlyQuery: ReadonlyQueryService) {}

  /**
   * 校验指标草稿；不通过时抛 422（带 `details.issues`），元数据查询失败抛 500。
   *
   * @param input 指标草稿
   */
  async validate(input: MetricDraft): Promise<void> {
    const issues: MetricValidationIssue[] = [];
    const aggregation = input.aggregation ?? 'custom';
    const filters = input.filters ?? [];

    // 白名单层：结构化口径先编译再校验；custom 直接校验表达式
    if (aggregation === 'custom') {
      this.collect(
        () => assertSafeExpression(input.expression ?? ''),
        'expression',
        issues,
      );
      if (filters.length > 0) {
        issues.push({
          field: 'filters',
          message:
            '自定义表达式不支持结构化过滤条件，请改用结构化聚合或把条件写进表达式',
        });
      }
    } else {
      this.collect(
        () =>
          assertSafeExpression(
            compileMetricExpression({
              aggregation,
              measure: input.measure ?? null,
            }),
          ),
        'expression',
        issues,
      );
    }
    this.collect(
      () => assertAnalyzableColumn(input.timeField ?? ''),
      'timeField',
      issues,
    );
    if (
      aggregation !== 'custom' &&
      !STRUCTURED_AGGREGATIONS.some((item) => item === aggregation)
    ) {
      issues.push({
        field: 'aggregation',
        message: `不支持的聚合方式：${aggregation}`,
      });
    }
    this.validateFilterShape(filters, issues);

    // 表级策略：白名单通过后再取策略，未登记的表直接拒绝，不兜底成不过滤
    const sourceTable = input.sourceTable ?? '';
    let policy: null | TableScopePolicy = null;
    try {
      assertSafeTable(sourceTable);
      policy = policyFor(sourceTable);
    } catch (error) {
      issues.push({ field: 'sourceTable', message: messageOf(error) });
    }
    const resolvedDimensions = policy
      ? this.resolveDimensions(input.dimensions ?? [], policy, issues)
      : [];

    // 库内元数据：表是否存在、各列是否真实存在（限定当前 schema）
    let tableColumns = new Set<string>();
    let userColumns = new Set<string>();
    try {
      if (policy) {
        tableColumns = await this.loadColumns(sourceTable);
        const tableExists = await this.tableExists(sourceTable);
        if (!tableExists) {
          issues.push({
            field: 'sourceTable',
            message: `取数表不存在：${sourceTable}`,
          });
        }
      }
      if (resolvedDimensions.some((item) => item.alias === 'u')) {
        userColumns = await this.loadColumns(JOINED_USER_TABLE);
      }
    } catch {
      throw new InternalServerErrorException('校验查询失败，请稍后重试');
    }

    if (
      input.timeField &&
      tableColumns.size > 0 &&
      !tableColumns.has(input.timeField)
    ) {
      issues.push({
        field: 'timeField',
        message: `时间字段 ${input.timeField} 在取数表中不存在`,
      });
    }

    for (const item of resolvedDimensions) {
      const columns = item.alias === 'u' ? userColumns : tableColumns;
      if (columns.size > 0 && !columns.has(item.column)) {
        const ownerTable =
          item.alias === 'u' ? '关联用户表 sys_user' : '取数表';
        issues.push({
          field: 'dimensions',
          message: `维度 ${item.dimension} 解析到${ownerTable}的 ${item.column}，该列在元数据中不存在；可改用 dept_id / username 或检查关联表`,
        });
      }
    }

    if (aggregation !== 'custom') {
      const measure = input.measure ?? null;
      if (
        measure &&
        measure !== '*' &&
        tableColumns.size > 0 &&
        !tableColumns.has(measure)
      ) {
        issues.push({
          field: 'measure',
          message: `度量列 ${measure} 在取数表中不存在`,
        });
      }
      if (measure && measure !== '*') {
        this.collect(() => assertAnalyzableColumn(measure), 'measure', issues);
      }
      for (const filter of filters) {
        this.collect(
          () => assertAnalyzableColumn(filter.column),
          'filters',
          issues,
        );
        if (tableColumns.size > 0 && !tableColumns.has(filter.column)) {
          issues.push({
            field: 'filters',
            message: `过滤列 ${filter.column} 在取数表中不存在`,
          });
        }
      }
      this.collect(() => compileMetricFilters(filters, 1), 'filters', issues);
    }

    if (issues.length > 0) {
      throw new UnprocessableEntityException({
        message: '指标配置未通过校验，请检查下列字段',
        details: { issues },
      });
    }
  }

  /** 执行一项白名单校验，失败时把文案收进 issues */
  private collect(
    check: () => void,
    field: string,
    issues: MetricValidationIssue[],
  ): void {
    try {
      check();
    } catch (error) {
      issues.push({ field, message: messageOf(error) });
    }
  }

  /** 读取某张表在当前 schema 下的全部列名 */
  private async loadColumns(table: string): Promise<Set<string>> {
    const rows = await this.readonlyQuery.query<{ column_name: string }>(
      `SELECT column_name FROM information_schema.columns
       WHERE table_schema = current_schema() AND table_name = $1`,
      [table],
    );
    return new Set(rows.map((row) => row.column_name));
  }

  /** 解析每个维度对应的表别名与列名；未知维度记入问题列表 */
  private resolveDimensions(
    dimensions: string[],
    policy: TableScopePolicy,
    issues: MetricValidationIssue[],
  ): ResolvedDimension[] {
    const resolved: ResolvedDimension[] = [];
    for (const dimension of dimensions) {
      try {
        const column = resolveDimensionColumn(policy, dimension);
        const match = /^([tu])\."([a-z0-9_]+)"$/.exec(column);
        if (!match) throw new Error(`非法的维度列：${column}`);
        resolved.push({
          alias: match[1] as 't' | 'u',
          column: match[2],
          dimension,
        });
      } catch (error) {
        issues.push({ field: 'dimensions', message: messageOf(error) });
      }
    }
    return resolved;
  }

  /** 取数表是否存在于当前 schema */
  private async tableExists(table: string): Promise<boolean> {
    const rows = await this.readonlyQuery.query<{ exists: boolean }>(
      `SELECT EXISTS (
        SELECT 1 FROM information_schema.tables
        WHERE table_schema = current_schema() AND table_name = $1
      ) AS exists`,
      [table],
    );
    return Boolean(rows[0]?.exists);
  }

  /** 校验过滤条件的形状：数量、列名、操作符与值类型 */
  private validateFilterShape(
    filters: MetricDraft['filters'],
    issues: MetricValidationIssue[],
  ): void {
    if (!Array.isArray(filters)) {
      issues.push({ field: 'filters', message: '过滤条件必须是数组' });
      return;
    }
    if (filters.length > MAX_FILTERS) {
      issues.push({
        field: 'filters',
        message: `过滤条件最多 ${MAX_FILTERS} 条，请合并同类条件`,
      });
    }
    for (const filter of filters) {
      if (!filter || typeof filter !== 'object') {
        issues.push({ field: 'filters', message: '过滤条件格式不正确' });
        continue;
      }
      this.collect(
        () => assertAnalyzableColumn(filter.column ?? ''),
        'filters',
        issues,
      );
      if (!FILTER_OPS.has(filter.op)) {
        issues.push({
          field: 'filters',
          message: `不支持的过滤操作：${String(filter.op)}`,
        });
        continue;
      }
      if (filter.op === 'is_null' || filter.op === 'not_null') continue;
      if (filter.op === 'in') {
        if (!Array.isArray(filter.value) || filter.value.length === 0) {
          issues.push({
            field: 'filters',
            message: `过滤列 ${filter.column} 的 in 取值必须是非空数组`,
          });
        } else if (filter.value.length > MAX_IN_VALUES) {
          issues.push({
            field: 'filters',
            message: `过滤列 ${filter.column} 的 in 最多 ${MAX_IN_VALUES} 个值`,
          });
        }
        continue;
      }
      // eq / neq 允许 null（编译成 IS NULL），其余比较必须给值
      if (
        filter.op !== 'eq' &&
        filter.op !== 'neq' &&
        (filter.value === undefined || filter.value === null)
      ) {
        issues.push({
          field: 'filters',
          message: `过滤列 ${filter.column} 缺少比较值`,
        });
      }
      if (
        filter.value !== null &&
        filter.value !== undefined &&
        typeof filter.value === 'object'
      ) {
        issues.push({
          field: 'filters',
          message: `过滤列 ${filter.column} 的比较值只支持字符串、数字或布尔`,
        });
      }
    }
  }
}

/** 取异常的人话文案，兜底为通用说明 */
function messageOf(error: unknown): string {
  return error instanceof Error && error.message ? error.message : '配置不合法';
}
