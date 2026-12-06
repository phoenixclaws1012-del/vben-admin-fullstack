import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';

/**
 * 通用分页查询参数。
 */
export class PaginationQueryDto {
  /** 当前页码，从 1 开始 */
  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsInt()
  @IsOptional()
  @Min(1)
  @Type(() => Number)
  page?: number;

  /** 每页条数，最大 200 */
  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 200 })
  @IsInt()
  @IsOptional()
  @Max(200)
  @Min(1)
  @Type(() => Number)
  pageSize?: number;
}
