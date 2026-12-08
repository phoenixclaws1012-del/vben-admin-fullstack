import type { ConfigOptions, UpdateConfigInput } from '@vben/contracts';

import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

/**
 * 更新参数入参；配置键与值类型创建后不允许修改。
 */
export class UpdateConfigDto implements UpdateConfigInput {
  /** 分类 */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(32)
  category?: string;

  /** 配置值；敏感项留空表示不修改 */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(10_000)
  configValue?: string;

  /** 是否公开读取 */
  @ApiPropertyOptional()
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
  @ApiPropertyOptional()
  @IsInt()
  @IsOptional()
  @Min(0)
  @Type(() => Number)
  sort?: number;
}
