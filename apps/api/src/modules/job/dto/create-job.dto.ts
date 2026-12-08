import type { CreateJobInput, JobStatus } from '@vben/contracts';

import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

/**
 * 创建定时任务。
 */
export class CreateJobDto implements CreateJobInput {
  /** cron 表达式 */
  @ApiProperty({ example: '*/30 * * * *' })
  @IsString()
  @MaxLength(64)
  @MinLength(1)
  cron!: string;

  /** 处理器标识 */
  @ApiProperty({ example: 'sessionCleanup' })
  @IsString()
  @MaxLength(64)
  handler!: string;

  /** 任务名称 */
  @ApiProperty()
  @IsString()
  @MaxLength(64)
  @MinLength(1)
  name!: string;

  /** 备注 */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(255)
  remark?: null | string;

  /** 失败重试间隔（秒） */
  @ApiPropertyOptional({ default: 60, maximum: 300, minimum: 1 })
  @IsInt()
  @IsOptional()
  @Max(300)
  @Min(1)
  @Type(() => Number)
  retryInterval?: number;

  /** 失败重试次数，0 表示不重试 */
  @ApiPropertyOptional({ default: 0, maximum: 5, minimum: 0 })
  @IsInt()
  @IsOptional()
  @Max(5)
  @Min(0)
  @Type(() => Number)
  retryTimes?: number;

  /** 初始状态 */
  @ApiPropertyOptional({ enum: [0, 1], default: 0 })
  @IsIn([0, 1])
  @IsOptional()
  @Type(() => Number)
  status?: JobStatus;
}
