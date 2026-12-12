import type { MetricDefinitionEntity } from '../agent/entities/metric-definition.entity';
import type { TableScopePolicy } from './data-scope-policy';

import {
  Injectable,
  InternalServerErrorException,
  UnprocessableEntityException,
} from '@nestjs/common';

import { policyFor } from './data-scope-policy';
import { resolveDimensionColumn } from './data-scope-sql';
import {
  assertSafeColumn,
  assertSafeExpression,
  assertSafeTable,
} from './metric-sql.guard';
import { ReadonlyQueryService } from './readonly-query.service';

/** 指标草稿（新增 / 更新入参） */
type MetricDraft = Partial<MetricDefinitionEntity> & { key: string };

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

    // 白名单层：表达式、取数表、时间字段列名规则
    this.collect(
      () => assertSafeExpression(input.expression ?? ''),
      'expression',
      issues,
    );
    this.collect(
      () => assertSafeColumn(input.timeField ?? ''),
      'timeField',
      issues,
    );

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
}

/** 取异常的人话文案，兜底为通用说明 */
function messageOf(error: unknown): string {
  return error instanceof Error && error.message ? error.message : '配置不合法';
}
