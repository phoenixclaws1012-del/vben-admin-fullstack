import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsOptional, IsString } from 'class-validator';

import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

/** 运行记录状态枚举（与契约 AgentRunStatus 一致） */
const RUN_STATUS = ['failed', 'running', 'stopped', 'succeeded'] as const;

/**
 * 运行记录筛选查询参数。
 *
 * 列表与汇总共用同一组条件，保证「汇总口径 = 列表口径」；
 * 时间按 createdAt 闭区间过滤，空值表示不限制。
 */
export class AgentRunQueryDto extends PaginationQueryDto {
  /** 按 Agent key 精确筛选 */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  agentKey?: string;

  /** 结束时间（ISO 字符串，含） */
  @ApiPropertyOptional({ description: 'ISO 字符串，按 createdAt 闭区间含结束' })
  @IsOptional()
  @IsString()
  endTime?: string;

  /** 只看含失败 span 的运行记录 */
  @ApiPropertyOptional({ default: false })
  @IsBoolean()
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true' || value === '1')
  failedSpanOnly?: boolean;

  /** 开始时间（ISO 字符串，含） */
  @ApiPropertyOptional({ description: 'ISO 字符串，按 createdAt 闭区间含开始' })
  @IsOptional()
  @IsString()
  startTime?: string;

  /** 按状态筛选 */
  @ApiPropertyOptional({ enum: RUN_STATUS })
  @IsIn(RUN_STATUS)
  @IsOptional()
  status?: (typeof RUN_STATUS)[number];
}
