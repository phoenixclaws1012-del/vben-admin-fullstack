import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

/** 更新 Agent 定义 */
export class UpdateAgentDefinitionDto {
  /** 路由描述 */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  /** 兜底模型 key */
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  fallbackModel?: null | string;

  /** 步数上限 */
  @ApiPropertyOptional({ maximum: 10, minimum: 1 })
  @IsInt()
  @IsOptional()
  @Max(10)
  @Min(1)
  maxSteps?: number;

  /** 主模型 key */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  model?: string;

  /** 展示名 */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  name?: string;

  /** 可见范围 */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  permissionScope?: string;

  /** 路由关键词 */
  @ApiPropertyOptional({ type: [String] })
  @IsArray()
  @IsOptional()
  @IsString({ each: true })
  routingKeywords?: string[];

  /** 系统提示词 */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  systemPrompt?: string;

  /** 超时毫秒 */
  @ApiPropertyOptional({ maximum: 120_000, minimum: 1000 })
  @IsInt()
  @IsOptional()
  @Max(120_000)
  @Min(1000)
  timeoutMs?: number;

  /** 上下文预算 */
  @ApiPropertyOptional({ maximum: 16_000, minimum: 2000 })
  @IsInt()
  @IsOptional()
  @Max(16_000)
  @Min(2000)
  tokenBudget?: number;

  /** 工具白名单 */
  @ApiPropertyOptional({ type: [String] })
  @IsArray()
  @IsOptional()
  @IsString({ each: true })
  tools?: string[];
}

/** 新增 Agent 定义 */
export class CreateAgentDefinitionDto {
  /** 路由描述 */
  @ApiProperty()
  @IsString()
  description!: string;

  /** 兜底模型 key */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  fallbackModel?: string;

  /** 全局唯一 key */
  @ApiProperty()
  @IsString()
  @Matches(/^[a-z][a-z0-9_-]{1,63}$/, {
    message: 'key 只能由小写字母、数字、下划线和连字符组成',
  })
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  key!: string;

  /** 步数上限 */
  @ApiPropertyOptional({ maximum: 10, minimum: 1 })
  @IsInt()
  @IsOptional()
  @Max(10)
  @Min(1)
  maxSteps?: number;

  /** 主模型 key */
  @ApiProperty()
  @IsString()
  model!: string;

  /** 展示名 */
  @ApiProperty()
  @IsString()
  name!: string;

  /** 可见范围 */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  permissionScope?: string;

  /** 路由关键词 */
  @ApiPropertyOptional({ type: [String] })
  @IsArray()
  @IsOptional()
  @IsString({ each: true })
  routingKeywords?: string[];

  /** 系统提示词 */
  @ApiProperty()
  @IsString()
  systemPrompt!: string;

  /** 超时毫秒 */
  @ApiPropertyOptional({ maximum: 120_000, minimum: 1000 })
  @IsInt()
  @IsOptional()
  @Max(120_000)
  @Min(1000)
  timeoutMs?: number;

  /** 上下文预算 */
  @ApiPropertyOptional({ maximum: 16_000, minimum: 2000 })
  @IsInt()
  @IsOptional()
  @Max(16_000)
  @Min(2000)
  tokenBudget?: number;

  /** 工具白名单 */
  @ApiPropertyOptional({ type: [String] })
  @IsArray()
  @IsOptional()
  @IsString({ each: true })
  tools?: string[];
}

/** 更新工具配置 */
export class UpdateAgentToolDto {
  /** 变更说明，写入不可变版本记录 */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  changeNote?: string;

  /** 是否弃用 */
  @ApiPropertyOptional()
  @IsBoolean()
  @IsOptional()
  deprecated?: boolean;

  /** 工具说明 */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  /** 是否启用 */
  @ApiPropertyOptional()
  @IsBoolean()
  @IsOptional()
  enabled?: boolean;

  /** 已发布 Agent 仍引用时，显式确认停用 */
  @ApiPropertyOptional()
  @IsBoolean()
  @IsOptional()
  force?: boolean;

  /** 配置负责人 */
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  owner?: null | string;

  /** 风险等级 */
  @ApiPropertyOptional({ enum: ['high', 'low', 'medium'] })
  @IsIn(['high', 'low', 'medium'])
  @IsOptional()
  riskLevel?: 'high' | 'low' | 'medium';
}

/** 回滚工具配置 */
export class RollbackAgentToolDto {
  /** 变更说明 */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  changeNote?: string;

  /** 已发布 Agent 仍引用且回滚后停用时，显式确认 */
  @ApiPropertyOptional()
  @IsBoolean()
  @IsOptional()
  force?: boolean;

  /** 目标版本 */
  @ApiProperty({ minimum: 1 })
  @IsInt()
  @Min(1)
  version!: number;
}

/** 指标过滤条件 */
export class MetricFilterDto {
  /** 取数表列名 */
  @ApiProperty()
  @IsString()
  column!: string;

  /** 操作符 */
  @ApiProperty({
    enum: ['eq', 'gt', 'gte', 'in', 'is_null', 'lt', 'lte', 'neq', 'not_null'],
  })
  @IsIn(['eq', 'gt', 'gte', 'in', 'is_null', 'lt', 'lte', 'neq', 'not_null'])
  op!:
    | 'eq'
    | 'gt'
    | 'gte'
    | 'in'
    | 'is_null'
    | 'lt'
    | 'lte'
    | 'neq'
    | 'not_null';

  /** 比较值；in 传数组，is_null / not_null 省略 */
  @ApiPropertyOptional()
  @IsOptional()
  value?: unknown;
}

/** 指标新增/更新 */
export class UpsertMetricDto {
  /** 聚合方式；custom 时直接使用 expression */
  @ApiPropertyOptional({
    enum: ['avg', 'count', 'count_distinct', 'custom', 'max', 'min', 'sum'],
  })
  @IsIn(['avg', 'count', 'count_distinct', 'custom', 'max', 'min', 'sum'])
  @IsOptional()
  aggregation?:
    | 'avg'
    | 'count'
    | 'count_distinct'
    | 'custom'
    | 'max'
    | 'min'
    | 'sum';

  /** 变更说明，写入指标版本历史 */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  changeNote?: string;

  /** 可用维度 */
  @ApiPropertyOptional({ type: [String] })
  @IsArray()
  @IsOptional()
  @IsString({ each: true })
  dimensions?: string[];

  /** 自定义聚合表达式；结构化口径由服务端编译后覆盖 */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  expression?: string;

  /** 结构化过滤条件 */
  @ApiPropertyOptional({ type: [MetricFilterDto] })
  @IsArray()
  @IsOptional()
  @Type(() => MetricFilterDto)
  @ValidateNested({ each: true })
  filters?: MetricFilterDto[];

  /** 指标 key */
  @ApiProperty()
  @IsString()
  key!: string;

  /** 度量列；count 允许 * */
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  measure?: null | string;

  /** 指标名 */
  @ApiProperty()
  @IsString()
  name!: string;

  /** 取数表 */
  @ApiProperty()
  @IsString()
  sourceTable!: string;

  /** 状态 */
  @ApiPropertyOptional({ maximum: 1, minimum: 0 })
  @IsInt()
  @IsOptional()
  @Max(1)
  @Min(0)
  status?: number;

  /** 同义词 */
  @ApiPropertyOptional({ type: [String] })
  @IsArray()
  @IsOptional()
  @IsString({ each: true })
  synonyms?: string[];

  /** 时间字段 */
  @ApiProperty()
  @IsString()
  timeField!: string;

  /** 单位 */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  unit?: string;
}

/** 按指标生成评测用例 */
export class GenerateMetricEvalCasesDto {
  /** 目标 Agent key，用例会挂在该 key 下 */
  @ApiProperty()
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  agentKey!: string;
}

/** 更新指标：字段全部可选，服务端按 id 合并旧值 */
export class UpdateMetricDto extends PartialType(UpsertMetricDto) {}

/** 回滚指标版本 */
export class RollbackMetricDto {
  /** 回滚说明 */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  changeNote?: string;

  /** 目标版本号 */
  @ApiProperty({ minimum: 1 })
  @IsInt()
  @Min(1)
  version!: number;
}

/** 导入指标 YAML */
export class ImportMetricYamlDto {
  /** YAML 文本 */
  @ApiProperty()
  @IsString()
  content!: string;

  /** 是否只校验不写入，默认 true */
  @ApiPropertyOptional()
  @IsBoolean()
  @IsOptional()
  dryRun?: boolean;

  /** 是否覆盖同名指标，默认 false */
  @ApiPropertyOptional()
  @IsBoolean()
  @IsOptional()
  overwrite?: boolean;
}

/** 更新模型 */
export class UpdateAgentModelDto {
  /** 能力标记 */
  @ApiPropertyOptional()
  @IsObject()
  @IsOptional()
  capabilities?: Record<string, boolean>;

  /** 上下文窗口 */
  @ApiPropertyOptional()
  @IsInt()
  @IsOptional()
  @Min(1024)
  contextWindow?: number;

  /** 最大输出 */
  @ApiPropertyOptional()
  @IsInt()
  @IsOptional()
  @Min(64)
  maxOutput?: number;

  /** 供应商原始模型名 */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  modelId?: string;

  /** 缓存命中输入单价 */
  @ApiPropertyOptional()
  @IsNumber()
  @IsOptional()
  @Min(0)
  priceCachedIn?: number;

  /** 输入单价 */
  @ApiPropertyOptional()
  @IsNumber()
  @IsOptional()
  @Min(0)
  priceIn?: number;

  /** 输出单价 */
  @ApiPropertyOptional()
  @IsNumber()
  @IsOptional()
  @Min(0)
  priceOut?: number;

  /** 所属供应商 */
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  providerId?: string;

  /** 状态 */
  @ApiPropertyOptional({ maximum: 1, minimum: 0 })
  @IsInt()
  @IsOptional()
  @Max(1)
  @Min(0)
  status?: number;
}

/** 新增模型 */
export class CreateAgentModelDto {
  /** 能力标记 */
  @ApiPropertyOptional()
  @IsObject()
  @IsOptional()
  capabilities?: Record<string, boolean>;

  /** 上下文窗口 */
  @ApiPropertyOptional({ minimum: 1024 })
  @IsInt()
  @IsOptional()
  @Min(1024)
  contextWindow?: number;

  /** 模型 key，供 Agent 定义引用；留空按模型名生成 */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Matches(/^[a-zA-Z0-9][a-zA-Z0-9._/-]{0,63}$/, {
    message: 'key 只能由字母、数字、点、下划线、斜杠和连字符组成',
  })
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim() || undefined : value,
  )
  key?: string;

  /** 最大输出 */
  @ApiPropertyOptional({ minimum: 64 })
  @IsInt()
  @IsOptional()
  @Min(64)
  maxOutput?: number;

  /** 供应商原始模型名 */
  @ApiProperty()
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  modelId!: string;

  /** 缓存命中输入单价 */
  @ApiPropertyOptional({ minimum: 0 })
  @IsNumber()
  @IsOptional()
  @Min(0)
  priceCachedIn?: number;

  /** 输入单价 */
  @ApiPropertyOptional({ minimum: 0 })
  @IsNumber()
  @IsOptional()
  @Min(0)
  priceIn?: number;

  /** 输出单价 */
  @ApiPropertyOptional({ minimum: 0 })
  @IsNumber()
  @IsOptional()
  @Min(0)
  priceOut?: number;

  /** 所属供应商 */
  @ApiProperty()
  @IsUUID()
  providerId!: string;

  /** 状态 */
  @ApiPropertyOptional({ maximum: 1, minimum: 0 })
  @IsInt()
  @IsOptional()
  @Max(1)
  @Min(0)
  status?: number;
}

/** 新增供应商 */
export class CreateAgentModelProviderDto {
  /** 密钥，明文只在提交时出现 */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  apiKey?: string;

  /** 兼容 OpenAI 协议的地址 */
  @ApiProperty()
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  baseUrl!: string;

  /** 供应商编码 */
  @ApiProperty()
  @IsString()
  @Matches(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/, {
    message: 'code 只能由字母、数字、下划线和连字符组成，保存时统一转小写',
  })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  code!: string;

  /** 是否启用 */
  @ApiPropertyOptional()
  @IsBoolean()
  @IsOptional()
  enabled?: boolean;

  /** 最大重试次数 */
  @ApiPropertyOptional({ minimum: 0 })
  @IsInt()
  @IsOptional()
  @Min(0)
  maxRetries?: number;

  /** 展示名 */
  @ApiProperty()
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  name!: string;

  /** 单次调用超时（毫秒） */
  @ApiPropertyOptional({ minimum: 1000 })
  @IsInt()
  @IsOptional()
  @Min(1000)
  timeoutMs?: number;
}

/** 更新供应商 */
export class UpdateAgentModelProviderDto {
  /** 新密钥；留空表示不修改 */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  apiKey?: string;

  /** 兼容 OpenAI 协议的地址 */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  baseUrl?: string;

  /** 是否启用 */
  @ApiPropertyOptional()
  @IsBoolean()
  @IsOptional()
  enabled?: boolean;

  /** 最大重试次数 */
  @ApiPropertyOptional({ minimum: 0 })
  @IsInt()
  @IsOptional()
  @Min(0)
  maxRetries?: number;

  /** 展示名 */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  name?: string;

  /** 单次调用超时（毫秒） */
  @ApiPropertyOptional({ minimum: 1000 })
  @IsInt()
  @IsOptional()
  @Min(1000)
  timeoutMs?: number;
}
