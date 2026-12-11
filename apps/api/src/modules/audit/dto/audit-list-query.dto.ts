import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';

import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

/**
 * Agent 变更记录列表筛选条件。
 *
 * 时间按 createdAt 闭区间过滤，空值表示不限制。
 */
export class AuditListQueryDto extends PaginationQueryDto {
  /** 按动作精确筛选 */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  action?: string;

  /** 按操作人用户 ID 精确筛选 */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  actorId?: string;

  /** 结束时间（ISO 字符串，含） */
  @ApiPropertyOptional({ description: 'ISO 字符串，按 createdAt 闭区间含结束' })
  @IsOptional()
  @IsString()
  endTime?: string;

  /** 按业务标识模糊筛选（Agent key、模型 key 等） */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  resourceKey?: string;

  /** 按资源类型精确筛选 */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  resourceType?: string;

  /** 开始时间（ISO 字符串，含） */
  @ApiPropertyOptional({ description: 'ISO 字符串，按 createdAt 闭区间含开始' })
  @IsOptional()
  @IsString()
  startTime?: string;
}
