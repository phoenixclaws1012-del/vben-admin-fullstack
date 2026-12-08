import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * 参数变更记录。
 *
 * 记录新增、修改、删除前后的值；敏感值统一打码，不落明文。
 */
@Entity('sys_config_log')
export class ConfigLogEntity {
  /** 操作：create / update / delete */
  @Column({ length: 16, type: 'varchar' })
  action!: string;

  /** 参数 ID，删除后仍保留用于追溯 */
  @Column({ name: 'config_id', length: 64, type: 'varchar' })
  @Index()
  configId!: string;

  /** 参数键 */
  @Column({ name: 'config_key', length: 128, type: 'varchar' })
  configKey!: string;

  /** 创建时间 */
  @CreateDateColumn({ name: 'create_time', type: 'timestamptz' })
  @Index()
  createTime!: Date;

  /** 主键 */
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /** 操作 IP */
  @Column({ length: 64, nullable: true, type: 'varchar' })
  ip!: null | string;

  /** 变更后值，敏感值打码 */
  @Column({ name: 'new_value', nullable: true, type: 'text' })
  newValue!: null | string;

  /** 变更前值，敏感值打码 */
  @Column({ name: 'old_value', nullable: true, type: 'text' })
  oldValue!: null | string;

  /** 操作人 ID */
  @Column({
    name: 'operator_id',
    length: 64,
    nullable: true,
    type: 'varchar',
  })
  operatorId!: null | string;

  /** 操作人姓名 */
  @Column({
    name: 'operator_name',
    length: 64,
    nullable: true,
    type: 'varchar',
  })
  operatorName!: null | string;
}
