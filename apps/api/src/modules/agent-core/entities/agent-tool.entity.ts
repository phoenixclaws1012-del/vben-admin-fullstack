import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/** 工具类型：只读直接执行，写入需要二次确认，交互用于反问 */
export type AgentToolKind = 'interactive' | 'read' | 'write';

/**
 * 工具注册表。
 *
 * 工具实现留在 `modules/agent-tools`，本表只存元信息与权限码；
 * Agent 定义通过 `tool_keys` 引用，不允许内联实现。
 */
@Entity('sys_agent_tool')
export class AgentToolEntity {
  /** 创建时间 */
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  /** 说明：什么时候用、什么时候不要用 */
  @Column({ type: 'text' })
  description!: string;

  /** 是否启用 */
  @Column({ default: true, type: 'boolean' })
  enabled!: boolean;

  /** 主键 */
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /** 入参 JSON Schema，只读展示 */
  @Column({
    default: () => "'{}'::jsonb",
    name: 'input_schema',
    type: 'jsonb',
  })
  inputSchema!: Record<string, unknown>;

  /** 工具 key，snake_case 动词开头 */
  @Column({ type: 'varchar', length: 64 })
  @Index({ unique: true })
  key!: string;

  /** 只读 / 写入 / 交互 */
  @Column({ default: 'read', type: 'varchar', length: 16 })
  kind!: AgentToolKind;

  /** 展示名 */
  @Column({ type: 'varchar', length: 64 })
  name!: string;

  /** 出参 JSON Schema，只读展示 */
  @Column({
    default: () => "'{}'::jsonb",
    name: 'output_schema',
    type: 'jsonb',
  })
  outputSchema!: Record<string, unknown>;

  /** 额外权限码，只读工具为空 */
  @Column({
    name: 'permission_code',
    nullable: true,
    type: 'varchar',
    length: 64,
  })
  permissionCode!: null | string;
}
