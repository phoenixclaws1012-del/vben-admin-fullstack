import type {
  ConfigOptions,
  ConfigValueType,
  CreateConfigInput,
} from '@vben/contracts';

import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
} from 'class-validator';

/** 参数键：小写字母开头，点号分层的 camelCase 片段 */
export const CONFIG_KEY_PATTERN = /^[a-z][a-zA-Z0-9]*(\.[a-zA-Z0-9]+)+$/;

/**
 * 创建参数入参。
 */
export class CreateConfigDto implements CreateConfigInput {
  /** 分类：user / security / ui / upload */
  @ApiPropertyOptional({ default: 'basic' })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  category?: string;

  /** 配置键 */
  @ApiProperty({ example: 'user.initPassword.mode' })
  @IsString()
  @Matches(CONFIG_KEY_PATTERN, {
    message: '配置键需使用点号分层，例如 user.initPassword.mode',
  })
  @MaxLength(128)
  configKey!: string;

  /** 配置值 */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(10_000)
  configValue?: string;

  /** 是否公开读取 */
  @ApiPropertyOptional({ default: false })
  @IsBoolean()
  @IsOptional()
  isPublic?: boolean;

  /** 额外约束 */
  @ApiPropertyOptional()
  @IsObject()
  @IsOptional()
  options?: ConfigOptions | null;

  /** 备注 */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(255)
  remark?: null | string;

  /** 排序 */
  @ApiPropertyOptional({ default: 0 })
  @IsInt()
  @IsOptional()
  @Min(0)
  @Type(() => Number)
  sort?: number;

  /** 值类型 */
  @ApiProperty({
    enum: ['boolean', 'enum', 'json', 'number', 'secret', 'string'],
  })
  @IsIn(['boolean', 'enum', 'json', 'number', 'secret', 'string'])
  valueType!: ConfigValueType;
}
