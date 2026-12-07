import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString } from 'class-validator';

import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

/**
 * 操作日志列表查询参数。
 */
export class LogListQueryDto extends PaginationQueryDto {
  /** 操作动作 */
  @ApiPropertyOptional({
    enum: ['clear', 'create', 'delete', 'export', 'update'],
  })
  @IsIn(['clear', 'create', 'delete', 'export', 'update'])
  @IsOptional()
  @IsString()
  action?: string;

  /** 创建时间上界，ISO 字符串 */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  endTime?: string;

  /** 业务模块 */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  module?: string;

  /** 创建时间下界，ISO 字符串 */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  startTime?: string;

  /** 状态：1 成功、0 失败 */
  @ApiPropertyOptional({ enum: ['0', '1'] })
  @IsIn(['0', '1'])
  @IsOptional()
  @IsString()
  status?: string;

  /** 被操作对象 ID，用于用户操作历史 */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  targetUserId?: string;

  /** 操作人账号，模糊匹配 */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  username?: string;
}
