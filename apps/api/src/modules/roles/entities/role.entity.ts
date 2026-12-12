import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * 系统角色。
 *
 * 对应表 `sys_role`。角色通过 `permissions` 中保存的菜单/按钮 ID
 * 决定用户可见的菜单与可用的权限码。
 */
@Entity('sys_role')
export class RoleEntity {
  /** 角色编码，全局唯一，例如 `super`、`admin` */
  @Column({ type: 'varchar', length: 64 })
  @Index({ unique: true })
  code!: string;

  /** 创建时间 */
  @CreateDateColumn({ name: 'create_time', type: 'timestamptz' })
  createTime!: Date;

  /**
   * 数据范围：
   * 1 全部数据、2 自定义部门、3 本部门、4 本部门及以下、5 仅本人、6 本人负责的部门
   */
  @Column({ name: 'data_scope', type: 'int', default: 5 })
  dataScope!: number;

  /** 自定义数据范围下的部门 ID 列表 */
  @Column({
    name: 'dept_ids',
    type: 'jsonb',
    default: () => "'[]'::jsonb",
  })
  deptIds!: string[];

  /** 角色主键（UUID） */
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /** 角色名称，用于展示 */
  @Column({ type: 'varchar', length: 64 })
  name!: string;

  /** 授权的菜单 ID 集合；`super` 角色使用 `['*']` 表示全部权限 */
  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" })
  permissions!: string[];

  /** 备注 */
  @Column({ type: 'varchar', length: 255, nullable: true })
  remark!: null | string;

  /** 状态：1 启用、0 禁用 */
  @Column({ type: 'int', default: 1 })
  status!: number;
}
