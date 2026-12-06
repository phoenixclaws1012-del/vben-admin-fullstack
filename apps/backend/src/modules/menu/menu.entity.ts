import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';

export type MenuType = 'button' | 'catalog' | 'embedded' | 'link' | 'menu';

@Entity('sys_menu')
export class MenuEntity {
  @PrimaryColumn({ type: 'varchar', length: 64 })
  id: string;

  @Index()
  @Column({ type: 'varchar', length: 64, nullable: true })
  pid: string | null;

  @Index({ unique: true })
  @Column({ type: 'varchar', length: 64 })
  name: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  path: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  component: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  redirect: string | null;

  @Column({ type: 'varchar', length: 16, default: 'menu' })
  type: MenuType;

  @Column({ name: 'auth_code', type: 'varchar', length: 128, nullable: true })
  authCode: string | null;

  @Column({ type: 'int', default: 1 })
  status: number;

  @Column({ type: 'int', default: 0 })
  sort: number;

  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" })
  meta: Record<string, any>;

  @CreateDateColumn({ name: 'create_time', type: 'timestamptz' })
  createTime: Date;

  @UpdateDateColumn({ name: 'update_time', type: 'timestamptz' })
  updateTime: Date;
}
