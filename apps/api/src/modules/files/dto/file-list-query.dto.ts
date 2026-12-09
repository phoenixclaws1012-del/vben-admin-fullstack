import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString } from 'class-validator';

import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

/** 允许按业务类型筛选的文件分类 */
export const FILE_BIZ_TYPES = ['avatar', 'common', 'import', 'notice'] as const;

/**
 * 文件列表查询参数。
 */
export class FileListQueryDto extends PaginationQueryDto {
  /** 业务类型 */
  @ApiPropertyOptional({ enum: FILE_BIZ_TYPES })
  @IsIn(FILE_BIZ_TYPES)
  @IsOptional()
  @IsString()
  bizType?: string;

  /** 文件名，模糊匹配 */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  name?: string;

  /** 上传人名称，模糊匹配 */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  uploader?: string;
}
