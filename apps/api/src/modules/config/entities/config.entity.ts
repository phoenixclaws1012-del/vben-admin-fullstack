import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

/**
 * 系统参数。
 *
 * 对应表 `sys_config`，保存需要运营调整的键值配置，例如初始密码策略、
 * 密码强度、分页大小与上传限制。业务规则本身仍写在代码里，这里只放开关与阈值。
 */
@Entity('sys_config')
export class ConfigEntity {
  /** 所属分类：user 用户、security 安全、ui 界面、upload 上传 */
  @Column({ type: 'varchar', length: 32, default: 'basic' })
  @Index()
  category!: string;

  /** 配置键，全局唯一，使用点号分层 */
  @Column({ name: 'config_key', type: 'varchar', length: 128 })
  @Index({ unique: true })
  configKey!: string;

  /** 配置值，统一按字符串存储，读取时按类型转换 */
  @Column({ name: 'config_value', type: 'text', nullable: true })
  configValue!: null | string;

  /** 创建时间 */
  @CreateDateColumn({ name: 'create_time', type: 'timestamptz' })
  createTime!: Date;

  /** 主键（UUID） */
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /** 是否内置项：内置项只能改值，不能删除、改键或改类型 */
  @Column({ name: 'is_builtin', type: 'boolean', default: false })
  isBuiltin!: boolean;

  /** 值是否已加密存储（仅敏感项） */
  @Column({ name: 'is_encrypted', type: 'boolean', default: false })
  isEncrypted!: boolean;

  /** 是否可公开读取：公开项可下发给前端启动时使用 */
  @Column({ name: 'is_public', type: 'boolean', default: false })
  isPublic!: boolean;

  /** 是否为敏感值：列表打码，仅超管可查看明文 */
  @Column({ name: 'is_secret', type: 'boolean', default: false })
  isSecret!: boolean;

  /** 额外约束，如枚举选项、数值上下限 */
  @Column({ type: 'jsonb', nullable: true })
  options!: null | Record<string, any>;

  /** 备注，说明用途与影响 */
  @Column({ type: 'varchar', length: 255, nullable: true })
  remark!: null | string;

  /** 排序值，越小越靠前 */
  @Column({ type: 'int', default: 0 })
  sort!: number;

  /** 最后修改人姓名 */
  @Column({ name: 'updated_by', type: 'varchar', length: 64, nullable: true })
  updatedBy!: null | string;

  /** 更新时间 */
  @UpdateDateColumn({ name: 'update_time', type: 'timestamptz' })
  updateTime!: Date;

  /** 值类型：string / number / boolean / enum / json / secret */
  @Column({
    name: 'value_type',
    type: 'varchar',
    length: 16,
    default: 'string',
  })
  valueType!: string;
}
