import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/** numeric 列按字符串返回，统一转成数字 */
const numericTransformer = {
  from: (value: null | number | string) => Number(value ?? 0),
  to: (value: number) => value,
};

/**
 * 模型。
 *
 * 定义表只引用这里的 `key`，换模型改绑定不改代码；
 * 单价按 1M token 记，成本才折算得准。
 */
@Entity('sys_agent_model')
export class AgentModelEntity {
  /** 能力标记，如 toolCall / structuredOutput */
  @Column({
    default: () => "'{}'::jsonb",
    type: 'jsonb',
  })
  capabilities!: Record<string, boolean>;

  /** 上下文窗口 */
  @Column({ default: 32_768, name: 'context_window', type: 'int' })
  contextWindow!: number;

  /** 创建时间 */
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  /** 主键 */
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /** 模型 key，例如 standard-chat */
  @Column({ type: 'varchar', length: 64 })
  @Index({ unique: true })
  key!: string;

  /** 最大输出 */
  @Column({ default: 2048, name: 'max_output', type: 'int' })
  maxOutput!: number;

  /** 供应商原始模型名 */
  @Column({ name: 'model_id', type: 'varchar', length: 128 })
  modelId!: string;

  /** 缓存命中输入单价（每 1M token） */
  @Column({
    default: 0,
    name: 'price_cached_in',
    precision: 12,
    scale: 4,
    transformer: numericTransformer,
    type: 'numeric',
  })
  priceCachedIn!: number;

  /** 输入单价（每 1M token） */
  @Column({
    default: 0,
    name: 'price_in',
    precision: 12,
    scale: 4,
    transformer: numericTransformer,
    type: 'numeric',
  })
  priceIn!: number;

  /** 输出单价（每 1M token） */
  @Column({
    default: 0,
    name: 'price_out',
    precision: 12,
    scale: 4,
    transformer: numericTransformer,
    type: 'numeric',
  })
  priceOut!: number;

  /** 所属供应商 */
  @Column({ name: 'provider_id', type: 'uuid' })
  @Index('IDX_agent_model_provider')
  providerId!: string;

  /** 状态：1 启用、0 停用 */
  @Column({ default: 1, type: 'int' })
  status!: number;
}
