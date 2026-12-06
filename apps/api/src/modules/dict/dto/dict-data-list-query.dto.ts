import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString } from 'class-validator';

import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

/**
 * 字典数据列表查询参数。
 */
export class DictDataListQueryDto extends PaginationQueryDto {
  /** 所属字典编码，必填 */
  @ApiProperty({ example: 'user_gender' })
  @IsString()
  dictCode!: string;

  /** 字典标签，模糊匹配 */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  label?: string;

  /** 状态：0 禁用、1 启用 */
  @ApiPropertyOptional({ enum: ['0', '1'] })
  @IsIn(['0', '1'])
  @IsOptional()
  @IsString()
  status?: string;
}
