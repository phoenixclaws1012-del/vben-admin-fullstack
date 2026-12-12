import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * 工具配置版本快照。
 *
 * 工具实现仍在代码里，表里只记录可运营的配置字段。每次修改或回滚都追加
 * 一条不可变快照，运行侧只读 `sys_agent_tool` 的当前版本，因此回滚不会
 * 影响历史审计，也不需要把旧版本常驻内存。
 */
@Entity('sys_agent_tool_revision')
@Index('IDX_agent_tool_revision_tool', ['toolId', 'version'])
export class AgentToolRevisionEntity {
  /** 本次变更动作：seed / update / rollback */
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

  /** 完整配置快照，字段与 `AgentToolItem` 的可运营部分一致 */
  @Column({ type: 'jsonb' })
  snapshot!: Record<string, unknown>;

  /** 回滚来源版本；普通更新为空 */
  @Column({ name: 'source_version', nullable: true, type: 'int' })
  sourceVersion!: null | number;

  /** 所属工具 */
  @Column({ name: 'tool_id', type: 'uuid' })
  toolId!: string;

  /** 版本号，从 1 开始单调递增 */
  @Column({ type: 'int' })
  version!: number;
}
