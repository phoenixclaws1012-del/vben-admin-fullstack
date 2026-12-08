import type { UpdateJobInput } from '@vben/contracts';

import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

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
}
