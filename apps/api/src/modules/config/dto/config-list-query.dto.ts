import type { ConfigListQuery } from '@vben/contracts';

import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, Min } from 'class-validator';

/**
 * 参数列表查询。
 */
export class ConfigListQueryDto implements ConfigListQuery {
  /** 分类 */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  category?: string;

  /** 关键字：匹配配置键或备注 */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  keyword?: string;

  /** 页码 */
  @ApiPropertyOptional({ default: 1 })
  @IsInt()
  @IsOptional()
  @Min(1)
  @Type(() => Number)
  page?: number;

  /** 每页条数 */
  @ApiPropertyOptional({ default: 20 })
  @IsInt()
  @IsOptional()
  @Max(200)
  @Min(1)
  @Type(() => Number)
  pageSize?: number;
}
