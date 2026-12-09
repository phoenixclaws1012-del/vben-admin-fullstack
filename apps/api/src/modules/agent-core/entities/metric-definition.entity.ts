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
  /** 创建时间 */
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  /** 可用维度 */
  @Column({ default: () => "'[]'::jsonb", type: 'jsonb' })
  dimensions!: string[];

  /** 聚合表达式 */
  @Column({ type: 'text' })
  expression!: string;

  /** 主键 */
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /** 指标 key，如 new_users */
  @Column({ type: 'varchar', length: 64 })
  @Index({ unique: true })
  key!: string;

  /** 指标名 */
  @Column({ type: 'varchar', length: 64 })
  name!: string;

  /** 数据范围注入方式：user / log / none */
  @Column({ default: 'none', name: 'scope_tag', type: 'varchar', length: 16 })
  scopeTag!: 'log' | 'none' | 'user';

  /** 取数表，只允许业务只读视图/表 */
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
}
