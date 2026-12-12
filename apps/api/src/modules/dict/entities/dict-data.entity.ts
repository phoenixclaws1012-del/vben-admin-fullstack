import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * 字典数据项。
 *
 * 对应表 `sys_dict_data`，通过 `dictCode` 关联 {@link DictTypeEntity.code}。
 */
@Entity('sys_dict_data')
export class DictDataEntity {
  /** 标签颜色，例如 `success`、`processing` */
  @Column({ type: 'varchar', length: 32, nullable: true })
  color!: null | string;

  /** 创建时间 */
  @CreateDateColumn({ name: 'create_time', type: 'timestamptz' })
  createTime!: Date;

  /** 所属字典编码，对应 `sys_dict_type.code` */
  @Column({ name: 'dict_code', type: 'varchar', length: 64 })
  @Index()
  dictCode!: string;

  /** 字典项主键（UUID） */
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /** 显示文本 */
  @Column({ type: 'varchar', length: 128 })
  label!: string;

  /** 备注 */
  @Column({ type: 'varchar', length: 255, nullable: true })
  remark!: null | string;

  /** 排序值，越小越靠前 */
  @Column({ type: 'int', default: 0 })
  sort!: number;

  /** 状态：1 启用、0 禁用 */
  @Column({ type: 'int', default: 1 })
  status!: number;

  /** 实际值 */
  @Column({ type: 'varchar', length: 128 })
  value!: string;
}
