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

  /** 部门主键（UUID） */
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /** 部门名称 */
  @Column({ type: 'varchar', length: 64 })
  name!: string;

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
