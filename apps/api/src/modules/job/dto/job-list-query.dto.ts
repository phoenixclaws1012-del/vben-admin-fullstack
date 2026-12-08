import type { JobStatus } from '@vben/contracts';

import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';

/**
 * 定时任务列表查询。
 */
export class JobListQueryDto {
  /** 处理器 */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  handler?: string;

  /** 名称关键字 */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  name?: string;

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

  /** 状态 */
  @ApiPropertyOptional({ enum: [0, 1] })
  @IsIn([0, 1])
  @IsOptional()
  @Type(() => Number)
  status?: JobStatus;
}
