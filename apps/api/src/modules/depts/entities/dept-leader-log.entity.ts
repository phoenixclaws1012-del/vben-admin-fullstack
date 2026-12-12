import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * 部门负责人变更记录。
 *
 * 现有操作日志只能说明「谁改过某个部门」，看不出负责人从谁换成了谁；
 * 这里单独记一条明细，用于回答「这个部门什么时候、被谁换了负责人」。
 */
@Entity('sys_dept_leader_log')
@Index('idx_dept_leader_log_dept', ['deptId', 'createTime'])
export class DeptLeaderLogEntity {
  /** 变更时间 */
  @CreateDateColumn({ name: 'create_time', type: 'timestamptz' })
  createTime!: Date;

  /** 部门 ID */
  @Column({ name: 'dept_id', type: 'varchar', length: 64 })
  deptId!: string;

  /** 部门名称快照，部门改名后仍能看懂历史 */
  @Column({ name: 'dept_name', type: 'varchar', length: 64 })
  deptName!: string;

  /** 记录主键（UUID） */
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /** 新负责人 ID，解绑时为空 */
  @Column({
    name: 'new_leader_id',
    type: 'varchar',
    length: 64,
    nullable: true,
  })
  newLeaderId!: null | string;

  /** 新负责人姓名快照 */
  @Column({
    name: 'new_leader_name',
    type: 'varchar',
    length: 64,
    nullable: true,
  })
  newLeaderName!: null | string;

  /** 旧负责人 ID，首次绑定或原为空时为空 */
  @Column({
    name: 'old_leader_id',
    type: 'varchar',
    length: 64,
    nullable: true,
  })
  oldLeaderId!: null | string;

  /** 旧负责人姓名快照 */
  @Column({
    name: 'old_leader_name',
    type: 'varchar',
    length: 64,
    nullable: true,
  })
  oldLeaderName!: null | string;

  /** 操作人 ID */
  @Column({
    name: 'operator_id',
    type: 'varchar',
    length: 64,
    nullable: true,
  })
  operatorId!: null | string;

  /** 操作人姓名 */
  @Column({
    name: 'operator_name',
    type: 'varchar',
    length: 64,
    nullable: true,
  })
  operatorName!: null | string;
}
