import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * 模型供应商。
 *
 * 密钥用 AES-GCM 加密入库，默认不参与查询；接口只返回掩码。
 * 迁移里不写任何密钥，密钥由运维在页面或环境变量注入。
 */
@Entity('sys_agent_model_provider')
export class AgentModelProviderEntity {
  /** 加密后的密钥，查询时默认不返回 */
  @Column({
    name: 'api_key_cipher',
    nullable: true,
    select: false,
    type: 'text',
  })
  apiKeyCipher!: null | string;

  /** 兼容 OpenAI 协议的地址 */
  @Column({ name: 'base_url', type: 'varchar', length: 255 })
  baseUrl!: string;

  /** 供应商编码，全局唯一 */
  @Column({ type: 'varchar', length: 64 })
  @Index({ unique: true })
  code!: string;

  /** 创建时间 */
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  /** 是否启用 */
  @Column({ default: true, type: 'boolean' })
  enabled!: boolean;

  /** 主键 */
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /** 最大重试次数 */
  @Column({ default: 1, name: 'max_retries', type: 'int' })
  maxRetries!: number;

  /** 展示名 */
  @Column({ type: 'varchar', length: 64 })
  name!: string;

  /** 单次调用超时（毫秒） */
  @Column({ default: 20_000, name: 'timeout_ms', type: 'int' })
  timeoutMs!: number;
}
