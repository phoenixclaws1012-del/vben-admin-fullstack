import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

/**
 * Agent 定义。
 *
 * Agent 是运行时里的一条配置记录，不是 Nest 模块。按 `(key, version)`
 * 存多版本，运行中的会话锁启动时的版本，回滚只需把旧版本重新发布。
 */
@Entity('sys_agent_definition')
@Index('IDX_agent_definition_status', ['status', 'key'])
@Index('UQ_agent_definition_key_version', ['key', 'version'], { unique: true })
export class AgentDefinitionEntity {
  /** 创建时间 */
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  /** 给路由模型看的描述：什么问题该找它 */
  @Column({ type: 'text' })
  description!: string;

  /** 兜底模型 key */
  @Column({
    name: 'fallback_model',
    nullable: true,
    type: 'varchar',
    length: 64,
  })
  fallbackModel!: null | string;

  /** 主键 */
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /** 全局唯一标识，路由与 trace 都用它 */
  @Column({ type: 'varchar', length: 64 })
  key!: string;

  /** 允许检索的知识域，P1 恒为空 */
  @Column({
    default: () => "'[]'::jsonb",
    name: 'knowledge_domains',
    type: 'jsonb',
  })
  knowledgeDomains!: string[];

  /** 步数上限 */
  @Column({ default: 5, name: 'max_steps', type: 'int' })
  maxSteps!: number;

  /** 主模型 key，对应 `sys_agent_model.key` */
  @Column({ type: 'varchar', length: 64 })
  model!: string;

  /** 展示名 */
  @Column({ type: 'varchar', length: 64 })
  name!: string;

  /** 可见范围：all / role:xxx,role:yyy / dept:xxx */
  @Column({ name: 'permission_scope', type: 'varchar', length: 255 })
  permissionScope!: string;

  /** 规则路由关键词，放在配置里避免 runtime 出现具体 Agent 名 */
  @Column({
    default: () => "'[]'::jsonb",
    name: 'routing_keywords',
    type: 'jsonb',
  })
  routingKeywords!: string[];

  /** 草稿 / 发布，只有 published 参与路由 */
  @Column({ default: 'draft', type: 'varchar', length: 16 })
  status!: string;

  /** 角色、边界与输出约束，不写路由规则 */
  @Column({ name: 'system_prompt', type: 'text' })
  systemPrompt!: string;

  /** 单次调用超时（毫秒） */
  @Column({ default: 20_000, name: 'timeout_ms', type: 'int' })
  timeoutMs!: number;

  /** 单次运行上下文上限（token） */
  @Column({ default: 8000, name: 'token_budget', type: 'int' })
  tokenBudget!: number;

  /** 工具白名单，只能引用已注册的工具 */
  @Column({
    default: () => "'[]'::jsonb",
    name: 'tool_keys',
    type: 'jsonb',
  })
  toolKeys!: string[];

  /** 更新时间 */
  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;

  /** 版本号 */
  @Column({ default: 1, type: 'int' })
  version!: number;
}
