import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';

/**
 * 任务执行记录查询。
 */
export class JobLogListQueryDto {
  /** 任务 ID */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  jobId?: string;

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

  /** 结果：1 成功、0 失败 */
  @ApiPropertyOptional({ enum: [0, 1] })
  @IsIn([0, 1])
  @IsOptional()
  @Type(() => Number)
  status?: number;
}
