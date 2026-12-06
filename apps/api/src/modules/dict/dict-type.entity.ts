import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * 字典类型。
 *
 * 对应表 `sys_dict_type`，例如 `user_gender`、`common_status`；
 * 具体字典项保存在 `sys_dict_data`。
 */
@Entity('sys_dict_type')
export class DictTypeEntity {
  /** 字典编码，全局唯一，前端通过该编码读取字典项 */
  @Column({ type: 'varchar', length: 64 })
  @Index({ unique: true })
  code!: string;

  /** 创建时间 */
  @CreateDateColumn({ name: 'create_time', type: 'timestamptz' })
  createTime!: Date;

  /** 字典类型主键（UUID） */
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /** 字典名称，用于展示 */
  @Column({ type: 'varchar', length: 64 })
  name!: string;

  /** 备注 */
  @Column({ type: 'varchar', length: 255, nullable: true })
  remark!: null | string;

  /** 状态：1 启用、0 禁用 */
  @Column({ type: 'int', default: 1 })
  status!: number;
}
