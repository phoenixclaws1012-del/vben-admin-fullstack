import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * 系统用户。
 *
 * 对应表 `sys_user`，保存登录账号、基础资料以及该用户拥有的角色编码。
 * 密码字段默认不参与查询，登录时需显式 `addSelect`。
 */
@Entity('sys_user')
export class UserEntity {
  /** 头像地址，形如 /uploads/avatars/xxx.png */
  @Column({ type: 'varchar', length: 255, nullable: true })
  avatar!: null | string;

  /** 创建时间 */
  @CreateDateColumn({ name: 'create_time', type: 'timestamptz' })
  createTime!: Date;

  /** 所属部门 ID，可为空 */
  @Column({ name: 'dept_id', type: 'varchar', length: 64, nullable: true })
  deptId!: null | string;

  /** 性别：0 未知、1 男、2 女 */
  @Column({ type: 'int', default: 0 })
  gender!: number;

  /** 登录后的默认首页 */
  @Column({
    name: 'home_path',
    type: 'varchar',
    length: 255,
    default: '/dashboard/workspace',
  })
  homePath!: string;

  /** 用户主键（UUID） */
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /** 个人简介 */
  @Column({ type: 'varchar', length: 255, nullable: true })
  introduction!: null | string;

  /** 是否必须先修改初始密码；管理员创建/重置密码后为 true */
  @Column({ name: 'must_change_password', type: 'boolean', default: false })
  mustChangePassword!: boolean;

  /** 用户昵称/姓名 */
  @Column({ type: 'varchar', length: 64 })
  name!: string;

  /** bcrypt 加密后的密码，查询时默认不返回 */
  @Column({ type: 'varchar', length: 128, select: false })
  password!: string;

  /** 最近一次设置密码的时间，用于有效期判断 */
  @Column({
    default: () => 'now()',
    name: 'password_updated_at',
    type: 'timestamptz',
  })
  passwordUpdatedAt!: Date;

  /** 岗位 ID 列表，仅做组织画像，不参与权限判断 */
  @Column({
    name: 'post_ids',
    type: 'jsonb',
    default: () => "'[]'::jsonb",
  })
  postIds!: string[];

  /** 备注 */
  @Column({ type: 'varchar', length: 255, nullable: true })
  remark!: null | string;

  /** 角色编码列表，例如 `['super']`、`['admin']` */
  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" })
  roles!: string[];

  /** 状态：1 启用、0 禁用。禁用后不能登录 */
  @Column({ type: 'int', default: 1 })
  status!: number;

  /** 登录用户名，全局唯一 */
  @Column({ type: 'varchar', length: 64 })
  @Index({ unique: true })
  username!: string;
}
