import type { MyNoticeListQuery } from '@vben/contracts';

import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsInt, IsOptional, Max, Min } from 'class-validator';

/**
 * 我的站内信查询。
 */
export class MyNoticeListQueryDto implements MyNoticeListQuery {
  /** 只看未读 */
  @ApiPropertyOptional({ default: false })
  @IsBoolean()
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true' || value === '1')
  onlyUnread?: boolean;

  /** 页码 */
  @ApiPropertyOptional({ default: 1 })
  @IsInt()
  @IsOptional()
  @Min(1)
  @Transform(({ value }) => Number(value))
  page?: number;

  /** 每页条数 */
  @ApiPropertyOptional({ default: 10 })
  @IsInt()
  @IsOptional()
  @Max(100)
  @Min(1)
  @Transform(({ value }) => Number(value))
  pageSize?: number;
}
