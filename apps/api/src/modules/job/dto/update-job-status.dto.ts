import type { JobStatus } from '@vben/contracts';

import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt } from 'class-validator';

/**
 * 启停定时任务。
 */
export class UpdateJobStatusDto {
  /** 状态：0 停用、1 启用 */
  @ApiProperty({ enum: [0, 1] })
  @IsIn([0, 1])
  @IsInt()
  @Type(() => Number)
  status!: JobStatus;
}
