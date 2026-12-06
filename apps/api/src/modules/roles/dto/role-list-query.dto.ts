import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString } from 'class-validator';

import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

/**
 * 角色列表查询参数。
 */
export class RoleListQueryDto extends PaginationQueryDto {
  /** 创建时间上界 */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  endTime?: string;

  /** 角色 ID，精确匹配 */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  id?: string;

  /** 角色名称，模糊匹配 */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  name?: string;

  /** 备注，模糊匹配 */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  remark?: string;

  /** 创建时间下界 */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  startTime?: string;

  /** 状态：0 禁用、1 启用 */
  @ApiPropertyOptional({ enum: ['0', '1'] })
  @IsIn(['0', '1'])
  @IsOptional()
  @IsString()
  status?: string;
}
