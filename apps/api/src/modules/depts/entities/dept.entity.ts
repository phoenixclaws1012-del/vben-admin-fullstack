import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * 组织部门。
 *
 * 对应表 `sys_dept`，通过 `pid` 组成树形结构。
 */
@Entity('sys_dept')
export class DeptEntity {
  /** 创建时间 */
  @CreateDateColumn({ name: 'create_time', type: 'timestamptz' })
  createTime!: Date;

  /** 联系邮箱 */
  @Column({ type: 'varchar', length: 128, nullable: true })
  email!: null | string;

  /** 部门主键（UUID） */
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /** 负责人 */
  @Column({ type: 'varchar', length: 64, nullable: true })
  leader!: null | string;

  /** 负责人用户 ID，绑定 `sys_user.id` */
  @Column({ name: 'leader_id', type: 'varchar', length: 64, nullable: true })
  @Index()
  leaderId!: null | string;

  /** 部门名称 */
  @Column({ type: 'varchar', length: 64 })
  name!: string;

  /** 联系电话 */
  @Column({ type: 'varchar', length: 32, nullable: true })
  phone!: null | string;

  /** 上级部门 ID，顶级部门为 null */
  @Column({ type: 'varchar', length: 64, nullable: true })
  @Index()
  pid!: null | string;

  /** 备注 */
  @Column({ type: 'varchar', length: 255, nullable: true })
  remark!: null | string;

  /** 同级排序值，越小越靠前 */
  @Column({ type: 'int', default: 0 })
  sort!: number;

  /** 状态：1 启用、0 禁用 */
  @Column({ type: 'int', default: 1 })
  status!: number;
}
