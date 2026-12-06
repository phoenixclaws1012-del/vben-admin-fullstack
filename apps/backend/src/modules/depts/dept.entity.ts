import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

@Entity('sys_dept')
export class DeptEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index()
  @Column({ type: 'varchar', length: 64, nullable: true })
  pid: string | null;

  @Column({ type: 'varchar', length: 64 })
  name: string;

  @Column({ type: 'int', default: 1 })
  status: number;

  @Column({ type: 'varchar', length: 255, nullable: true })
  remark: string | null;

  @Column({ type: 'int', default: 0 })
  sort: number;

  @CreateDateColumn({ name: 'create_time', type: 'timestamptz' })
  createTime: Date;
}
