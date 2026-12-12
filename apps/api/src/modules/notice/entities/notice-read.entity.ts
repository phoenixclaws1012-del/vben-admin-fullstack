import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';

/**
 * 通知已读记录。
 *
 * 一条通知每个用户最多一条记录，唯一索引保证重复标记已读幂等。
 */
@Entity('sys_notice_read')
@Unique('uk_notice_read_notice_user', ['noticeId', 'userId'])
export class NoticeReadEntity {
  /** 主键 */
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /** 通知 ID */
  @Column({ name: 'notice_id', type: 'uuid' })
  @Index()
  noticeId!: string;

  /** 阅读时间 */
  @CreateDateColumn({ name: 'read_time', type: 'timestamptz' })
  readTime!: Date;

  /** 用户 ID */
  @Column({ name: 'user_id', type: 'varchar', length: 64 })
  @Index()
  userId!: string;
}
