import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsOptional,
  IsString,
  IsUUID,
} from 'class-validator';

/** 列表查询参数：按 Agent key 精确取用例 */
export class AgentEvalCaseQueryDto {
  /** Agent key */
  @ApiProperty()
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  agentKey!: string;
}

/** 新增评测用例 */
export class CreateAgentEvalCaseDto {
  /** 所属 Agent key，必须对应已存在的定义 */
  @ApiProperty()
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  agentKey!: string;

  /** 是否参与评测，默认 true */
  @ApiPropertyOptional()
  @IsBoolean()
  @IsOptional()
  enabled?: boolean;

  /** 期望命中的指标 key，写入前去重 trim */
  @ApiProperty({ type: [String] })
  @IsArray()
  @IsString({ each: true })
  expected!: string[];

  /** 问题 */
  @ApiProperty()
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  input!: string;

  /** 标签 */
  @ApiPropertyOptional({ type: [String] })
  @IsArray()
  @IsOptional()
  @IsString({ each: true })
  tags?: string[];
}

/** 更新评测用例；不允许改动所属 Agent key */
export class UpdateAgentEvalCaseDto {
  /** 是否参与评测 */
  @ApiPropertyOptional()
  @IsBoolean()
  @IsOptional()
  enabled?: boolean;

  /** 期望命中的指标 key，写入前去重 trim */
  @ApiProperty({ type: [String] })
  @IsArray()
  @IsString({ each: true })
  expected!: string[];

  /** 问题 */
  @ApiProperty()
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  input!: string;

  /** 标签 */
  @ApiPropertyOptional({ type: [String] })
  @IsArray()
  @IsOptional()
  @IsString({ each: true })
  tags?: string[];
}

/** 立即评测入参：只按定义主键跑一次，不改发布状态 */
export class RunEvalDto {
  /** 定义主键 */
  @ApiProperty()
  @IsUUID()
  definitionId!: string;
}
