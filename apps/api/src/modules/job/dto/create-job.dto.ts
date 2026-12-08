import type { CreateJobInput, JobStatus } from '@vben/contracts';

import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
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

  /** 初始状态 */
  @ApiPropertyOptional({ enum: [0, 1], default: 0 })
  @IsIn([0, 1])
  @IsOptional()
  @Type(() => Number)
  status?: JobStatus;
}
