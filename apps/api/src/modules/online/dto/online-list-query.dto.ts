import type { OnlineListQuery } from '@vben/contracts';

import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, Min } from 'class-validator';

/**
 * 在线用户查询。
 */
export class OnlineListQueryDto implements OnlineListQuery {
  /** 部门 ID，包含下级部门 */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  deptId?: string;

  /** 登录时间上界 */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  endTime?: string;

  /** IP，模糊匹配 */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  ip?: string;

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

  /** 登录时间下界，ISO 或 `YYYY-MM-DD HH:mm:ss` */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  startTime?: string;

  /** 登录账号，模糊匹配 */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  username?: string;
}
