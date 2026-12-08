import type {
  TransferKind,
  TransferModule,
  TransferStatus,
} from '@vben/contracts';

import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';

/**
 * 导入导出任务列表查询。
 */
export class TransferTaskListQueryDto {
  /** 任务类型 */
  @ApiPropertyOptional({ enum: ['import', 'export'] })
  @IsIn(['export', 'import'])
  @IsOptional()
  kind?: TransferKind;

  /** 业务模块 */
  @ApiPropertyOptional({ enum: ['user', 'operationLog', 'loginLog', 'dict'] })
  @IsIn(['dict', 'loginLog', 'operationLog', 'user'])
  @IsOptional()
  module?: TransferModule;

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

  /** 任务状态 */
  @ApiPropertyOptional({
    enum: ['pending', 'running', 'success', 'partial', 'failed'],
  })
  @IsIn(['failed', 'partial', 'pending', 'running', 'success'])
  @IsOptional()
  status?: TransferStatus;
}
