import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  Min,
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

/** 更新工具 */
export class UpdateAgentToolDto {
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
}

/** 指标新增/更新 */
export class UpsertMetricDto {
  /** 可用维度 */
  @ApiPropertyOptional({ type: [String] })
  @IsArray()
  @IsOptional()
  @IsString({ each: true })
  dimensions?: string[];

  /** 聚合表达式 */
  @ApiProperty()
  @IsString()
  expression!: string;

  /** 指标 key */
  @ApiProperty()
  @IsString()
  key!: string;

  /** 指标名 */
  @ApiProperty()
  @IsString()
  name!: string;

  /** 数据范围注入方式 */
  @ApiPropertyOptional({ enum: ['user', 'log', 'none'] })
  @IsIn(['user', 'log', 'none'])
  @IsOptional()
  scopeTag?: 'log' | 'none' | 'user';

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

/** 更新模型 */
export class UpdateAgentModelDto {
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

  /** 状态 */
  @ApiPropertyOptional({ maximum: 1, minimum: 0 })
  @IsInt()
  @IsOptional()
  @Max(1)
  @Min(0)
  status?: number;
}
