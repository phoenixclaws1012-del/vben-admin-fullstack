import type { UpdateJobInput } from '@vben/contracts';

import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

/**
 * 更新定时任务；状态单独通过启停接口调整。
 */
export class UpdateJobDto implements UpdateJobInput {
  /** cron 表达式 */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(64)
  @MinLength(1)
  cron?: string;

  /** 处理器标识 */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(64)
  handler?: string;

  /** 任务名称 */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(64)
  @MinLength(1)
  name?: string;

  /** 备注 */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(255)
  remark?: null | string;

  /** 失败重试间隔（秒） */
  @ApiPropertyOptional({ maximum: 300, minimum: 1 })
  @IsInt()
  @IsOptional()
  @Max(300)
  @Min(1)
  @Type(() => Number)
  retryInterval?: number;

  /** 失败重试次数，0 表示不重试 */
  @ApiPropertyOptional({ maximum: 5, minimum: 0 })
  @IsInt()
  @IsOptional()
  @Max(5)
  @Min(0)
  @Type(() => Number)
  retryTimes?: number;
}
