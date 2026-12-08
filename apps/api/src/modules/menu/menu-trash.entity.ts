import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * 菜单删除快照（回收站）。
 *
 * 删除菜单会级联删除整棵子树并清理角色权限，误删后无法恢复；
 * 这里在删除前保存整棵子树的菜单行与各角色被移除的权限，支持一键还原。
 */
@Entity('sys_menu_trash')
@Index('idx_menu_trash_time', ['createTime'])
export class MenuTrashEntity {
  /** 删除时间 */
  @CreateDateColumn({ name: 'create_time', type: 'timestamptz' })
  createTime!: Date;

  /** 记录主键（UUID） */
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /** 被删除的菜单行快照（含整棵子树） */
  @Column({ type: 'jsonb' })
  menus!: Record<string, any>[];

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

  /** 各角色被移除的菜单权限，恢复时按角色回填 */
  @Column({
    name: 'role_permissions',
    type: 'jsonb',
    default: () => "'[]'::jsonb",
  })
  rolePermissions!: Array<{ permissions: string[]; roleId: string }>;

  /** 被删除根菜单 ID */
  @Column({ name: 'root_id', type: 'varchar', length: 64 })
  rootId!: string;

  /** 被删除根菜单标题快照 */
  @Column({ name: 'root_name', type: 'varchar', length: 128 })
  rootName!: string;
}
