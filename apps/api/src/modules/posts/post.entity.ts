import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * 系统岗位。
 *
 * 对应表 `sys_post`。岗位只做组织画像，不参与权限判断；
 * 用户通过 `sys_user.post_ids` 关联多个岗位。
 */
@Entity('sys_post')
export class PostEntity {
  /** 岗位编码，全局唯一，例如 `dev`、`pm` */
  @Column({ type: 'varchar', length: 64 })
  @Index({ unique: true })
  code!: string;

  /** 创建时间 */
  @CreateDateColumn({ name: 'create_time', type: 'timestamptz' })
  createTime!: Date;

  /** 岗位主键（UUID） */
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /** 岗位名称，用于展示 */
  @Column({ type: 'varchar', length: 64 })
  name!: string;

  /** 备注 */
  @Column({ type: 'varchar', length: 255, nullable: true })
  remark!: null | string;

  /** 排序值，越小越靠前 */
  @Column({ type: 'int', default: 0 })
  sort!: number;

  /** 状态：1 启用、0 禁用 */
  @Column({ type: 'int', default: 1 })
  status!: number;
}
