import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString } from 'class-validator';

import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

/**
 * 岗位列表查询参数。
 */
export class PostListQueryDto extends PaginationQueryDto {
  /** 岗位编码，模糊匹配 */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  code?: string;

  /** 岗位名称，模糊匹配 */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  name?: string;

  /** 状态：0 禁用、1 启用 */
  @ApiPropertyOptional({ enum: ['0', '1'] })
  @IsIn(['0', '1'])
  @IsOptional()
  @IsString()
  status?: string;
}
