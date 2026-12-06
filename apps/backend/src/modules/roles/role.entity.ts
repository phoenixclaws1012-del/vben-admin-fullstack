import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

@Entity('sys_role')
export class RoleEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 64 })
  name: string;

  @Index({ unique: true })
  @Column({ type: 'varchar', length: 64 })
  code: string;

  @Column({ type: 'int', default: 1 })
  status: number;

  @Column({ type: 'varchar', length: 255, nullable: true })
  remark: string | null;

  /** 授权的菜单 ID 集合 */
  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" })
  permissions: string[];

  @CreateDateColumn({ name: 'create_time', type: 'timestamptz' })
  createTime: Date;
}
