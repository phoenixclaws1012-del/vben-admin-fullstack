import type { MetricAggregation, MetricFilter } from '@vben/contracts';

import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * 指标语义层。
 *
 * `expression` 只允许聚合表达式白名单，`source_table` 与 `time_field`
 * 也来自本表，模型只能传指标 key 与时间范围，不能传 SQL。
 */
@Entity('sys_metric_definition')
export class MetricDefinitionEntity {
  /** 聚合方式；custom 表示沿用 expression 里的自定义表达式 */
  @Column({ default: 'custom', type: 'varchar', length: 16 })
  aggregation!: MetricAggregation;

  /** 创建时间 */
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  /** 可用维度 */
  @Column({ default: () => "'[]'::jsonb", type: 'jsonb' })
  dimensions!: string[];

  /** 聚合表达式：结构化口径由服务端编译后回写，custom 时由人工填写 */
  @Column({ type: 'text' })
  expression!: string;

  /** 结构化过滤条件，只作用于取数表自身列 */
  @Column({ default: () => "'[]'::jsonb", type: 'jsonb' })
  filters!: MetricFilter[];

  /** 主键 */
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /** 指标 key，如 new_users */
  @Column({ type: 'varchar', length: 64 })
  @Index({ unique: true })
  key!: string;

  /** 度量列；count 允许 *，其余聚合必填 */
  @Column({ nullable: true, type: 'varchar', length: 64 })
  measure!: null | string;

  /** 指标名 */
  @Column({ type: 'varchar', length: 64 })
  name!: string;

  /** 取数表，只允许业务只读视图/表；数据范围由表级策略决定，不在指标上配置 */
  @Column({ name: 'source_table', type: 'varchar', length: 64 })
  sourceTable!: string;

  /** 状态：1 启用、0 停用 */
  @Column({ default: 1, type: 'int' })
  status!: number;

  /** 同义词，用于 search_metrics 与规则路由 */
  @Column({ default: () => "'[]'::jsonb", type: 'jsonb' })
  synonyms!: string[];

  /** 时间字段 */
  @Column({ name: 'time_field', type: 'varchar', length: 64 })
  timeField!: string;

  /** 单位 */
  @Column({ default: '', type: 'varchar', length: 16 })
  unit!: string;

  /** 最后更新时间 */
  @Column({
    default: () => 'now()',
    name: 'updated_at',
    type: 'timestamptz',
  })
  updatedAt!: Date;

  /** 最后操作人主键 */
  @Column({ name: 'updated_by', nullable: true, type: 'uuid' })
  updatedBy!: null | string;

  /** 最后操作人名称，保留当时名称 */
  @Column({
    name: 'updated_by_name',
    nullable: true,
    type: 'varchar',
    length: 64,
  })
  updatedByName!: null | string;

  /** 版本号，从 1 开始；每次保存或回滚递增 */
  @Column({ default: 1, type: 'int' })
  version!: number;
}
