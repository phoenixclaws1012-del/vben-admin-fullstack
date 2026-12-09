import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';

import { FILE_BIZ_TYPES } from './file-list-query.dto';

/** 上传文件附带的业务类型 */
export class UploadFileDto {
  /** 业务类型，缺省为 common */
  @ApiPropertyOptional({ enum: FILE_BIZ_TYPES })
  @IsIn(FILE_BIZ_TYPES)
  @IsOptional()
  bizType?: string;
}

/** 引用计数增量 */
export class ReferenceFileDto {
  /** +1 绑定，-1 解绑 */
  @IsIn([-1, 1])
  @Type(() => Number)
  delta!: number;
}

/** 临时文件清理参数 */
export class CleanupFilesDto {
  /** 保留天数，默认 7 */
  @ApiPropertyOptional({ default: 7, maximum: 365, minimum: 1 })
  @IsInt()
  @IsOptional()
  @Max(365)
  @Min(1)
  @Type(() => Number)
  days?: number;

  /** 单次最多清理数量，默认 500 */
  @ApiPropertyOptional({ default: 500, maximum: 2000, minimum: 1 })
  @IsInt()
  @IsOptional()
  @Max(2000)
  @Min(1)
  @Type(() => Number)
  limit?: number;
}
