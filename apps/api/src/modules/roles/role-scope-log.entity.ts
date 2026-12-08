import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * 角色数据范围变更记录。
 *
 * 只记录数据范围（`dataScope`）与自定义部门列表（`deptIds`）的变化，
 * 角色改名、权限调整由操作日志覆盖，这里回答「谁能看多大范围被谁改了」。
 */
@Entity('sys_role_scope_log')
@Index('idx_role_scope_log_role', ['roleId', 'createTime'])
export class RoleScopeLogEntity {
  /** 变更时间 */
  @CreateDateColumn({ name: 'create_time', type: 'timestamptz' })
  createTime!: Date;

  /** 记录主键（UUID） */
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /** 新部门范围；非「自定义部门」时为空数组 */
  @Column({
    name: 'new_dept_ids',
    type: 'jsonb',
    default: () => "'[]'::jsonb",
  })
  newDeptIds!: string[];

  /** 新数据范围：1–6 */
  @Column({ name: 'new_scope', type: 'int' })
  newScope!: number;

  /** 旧部门范围 */
  @Column({
    name: 'old_dept_ids',
    type: 'jsonb',
    default: () => "'[]'::jsonb",
  })
  oldDeptIds!: string[];

  /** 旧数据范围：1–6 */
  @Column({ name: 'old_scope', type: 'int' })
  oldScope!: number;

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

  /** 角色 ID */
  @Column({ name: 'role_id', type: 'uuid' })
  roleId!: string;

  /** 角色名称快照，角色改名后仍能看懂历史 */
  @Column({ name: 'role_name', type: 'varchar', length: 64 })
  roleName!: string;
}
