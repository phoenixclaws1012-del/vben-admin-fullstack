import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * 指标定义版本快照。
 *
 * 每次新增、更新、导入或回滚都追加一条不可变快照；运行侧只读
 * `sys_metric_definition` 的当前版本，因此回滚不会覆盖历史，也不会
 * 让运行中的 Agent 读到未经验证的中间状态。
 */
@Entity('sys_metric_definition_revision')
@Index('IDX_metric_revision_metric', ['metricId', 'version'])
export class MetricDefinitionRevisionEntity {
  /** 本次变更动作：seed / create / update / import / rollback */
  @Column({ default: 'update', type: 'varchar', length: 16 })
  action!: string;

  /** 变更说明 */
  @Column({ name: 'change_note', nullable: true, type: 'text' })
  changeNote!: null | string;

  /** 创建时间 */
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  /** 主键 */
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /** 所属指标 */
  @Column({ name: 'metric_id', type: 'uuid' })
  metricId!: string;

  /** 操作人主键 */
  @Column({ name: 'operator_id', nullable: true, type: 'uuid' })
  operatorId!: null | string;

  /** 操作人名称，历史记录保留当时名称 */
  @Column({
    name: 'operator_name',
    nullable: true,
    type: 'varchar',
    length: 64,
  })
  operatorName!: null | string;

  /** 完整口径快照 */
  @Column({ type: 'jsonb' })
  snapshot!: Record<string, unknown>;

  /** 回滚来源版本；普通更新为空 */
  @Column({ name: 'source_version', nullable: true, type: 'int' })
  sourceVersion!: null | number;

  /** 版本号，从 1 开始单调递增 */
  @Column({ type: 'int' })
  version!: number;
}
