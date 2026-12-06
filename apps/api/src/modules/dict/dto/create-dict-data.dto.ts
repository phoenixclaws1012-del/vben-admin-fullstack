import type { CreateDictDataInput } from '@vben/contracts';

import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

/**
 * 创建字典数据项参数。
 */
export class CreateDictDataDto implements CreateDictDataInput {
  /** 标签颜色 */
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  color?: null | string;

  /** 所属字典编码 */
  @ApiProperty({ example: 'user_gender' })
  @IsString()
  @MaxLength(64)
  @MinLength(1)
  dictCode!: string;

  /** 显示文本 */
  @ApiProperty({ example: '男' })
  @IsString()
  @MaxLength(128)
  @MinLength(1)
  label!: string;

  /** 备注 */
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  remark?: null | string;

  /** 排序值，越小越靠前 */
  @ApiPropertyOptional({ default: 0 })
  @IsInt()
  @IsOptional()
  @Type(() => Number)
  sort?: number;

  /** 状态：1 启用、0 禁用 */
  @ApiPropertyOptional({ enum: [0, 1], default: 1 })
  @IsIn([0, 1])
  @IsInt()
  @IsOptional()
  @Type(() => Number)
  status?: 0 | 1;

  /** 实际值 */
  @ApiProperty({ example: '1' })
  @IsString()
  @MaxLength(128)
  value!: string;
}
