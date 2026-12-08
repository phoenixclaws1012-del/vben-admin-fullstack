import type { NoticeStatus, NoticeType } from '@vben/contracts';

import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

/**
 * 通知公告。
 *
 * 对应表 `sys_notice`：管理员维护标题、正文、类型与接收范围，
 * 发布后进入全员或指定部门的站内信，撤回后从站内信消失。
 */
@Entity('sys_notice')
export class NoticeEntity {
  /** 正文 */
  @Column({ type: 'text' })
  content!: string;

  /** 创建时间 */
  @CreateDateColumn({ name: 'create_time', type: 'timestamptz' })
  createTime!: Date;

  /** 接收部门 ID，空表示全员 */
  @Column({ name: 'dept_id', type: 'varchar', length: 64, nullable: true })
  @Index()
  deptId!: null | string;

  /** 主键 */
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /** 是否包含下级部门 */
  @Column({ name: 'include_child', type: 'boolean', default: false })
  includeChild!: boolean;

  /** 发布时间，未发布为空 */
  @Column({ name: 'published_at', type: 'timestamptz', nullable: true })
  publishedAt!: Date | null;

  /** 发布人 ID */
  @Column({
    name: 'publisher_id',
    type: 'varchar',
    length: 64,
    nullable: true,
  })
  publisherId!: null | string;

  /** 发布人姓名快照 */
  @Column({
    name: 'publisher_name',
    type: 'varchar',
    length: 64,
    nullable: true,
  })
  publisherName!: null | string;

  /** 备注 */
  @Column({ type: 'varchar', length: 255, nullable: true })
  remark!: null | string;

  /** 状态：0 草稿、1 已发布、2 已撤回 */
  @Column({ type: 'int', default: 0 })
  @Index()
  status!: NoticeStatus;

  /** 标题 */
  @Column({ type: 'varchar', length: 128 })
  title!: string;

  /** 类型：1 通知、2 公告 */
  @Column({ type: 'int', default: 1 })
  type!: NoticeType;

  /** 更新时间 */
  @UpdateDateColumn({ name: 'update_time', type: 'timestamptz' })
  updateTime!: Date;
}
