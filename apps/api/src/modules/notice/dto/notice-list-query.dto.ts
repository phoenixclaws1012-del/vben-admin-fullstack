import type {
  NoticeListQuery,
  NoticeStatus,
  NoticeType,
} from '@vben/contracts';

import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';

/**
 * 通知公告列表查询。
 */
export class NoticeListQueryDto implements NoticeListQuery {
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
  @ApiPropertyOptional({ enum: [0, 1, 2] })
  @IsIn([0, 1, 2])
  @IsOptional()
  @Type(() => Number)
  status?: NoticeStatus;

  /** 标题关键字 */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  title?: string;

  /** 类型 */
  @ApiPropertyOptional({ enum: [1, 2] })
  @IsIn([1, 2])
  @IsOptional()
  @Type(() => Number)
  type?: NoticeType;
}
