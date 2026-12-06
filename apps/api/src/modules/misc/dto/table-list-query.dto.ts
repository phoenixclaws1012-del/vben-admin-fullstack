import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString } from 'class-validator';

import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

/**
 * 高级表格演示查询参数。
 */
export class TableListQueryDto extends PaginationQueryDto {
  /** 排序字段 */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  sortBy?: string;

  /** 排序方向 */
  @ApiPropertyOptional({ enum: ['asc', 'desc'] })
  @IsIn(['asc', 'desc'])
  @IsOptional()
  @IsString()
  sortOrder?: string;
}
