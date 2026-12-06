import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

@Entity('sys_user')
export class UserEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index({ unique: true })
  @Column({ type: 'varchar', length: 64 })
  username: string;

  @Column({ type: 'varchar', length: 128, select: false })
  password: string;

  @Column({ type: 'varchar', length: 64 })
  name: string;

  @Column({ type: 'int', default: 0 })
  gender: number;

  @Column({ type: 'int', default: 1 })
  status: number;

  @Column({ name: 'dept_id', type: 'varchar', length: 64, nullable: true })
  deptId: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  remark: string | null;

  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" })
  roles: string[];

  @Column({
    name: 'home_path',
    type: 'varchar',
    length: 255,
    default: '/dashboard/workspace',
  })
  homePath: string;

  @CreateDateColumn({ name: 'create_time', type: 'timestamptz' })
  createTime: Date;
}
