import type { CreateDictTypeInput } from '@vben/contracts';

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
 * 创建字典类型参数。
 */
export class CreateDictTypeDto implements CreateDictTypeInput {
  /** 字典编码，全局唯一 */
  @ApiProperty({ example: 'user_gender' })
  @IsString()
  @MaxLength(64)
  @MinLength(1)
  code!: string;

  /** 字典名称 */
  @ApiProperty({ example: '用户性别' })
  @IsString()
  @MaxLength(64)
  @MinLength(1)
  name!: string;

  /** 备注 */
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  remark?: null | string;

  /** 状态：1 启用、0 禁用 */
  @ApiPropertyOptional({ enum: [0, 1], default: 1 })
  @IsIn([0, 1])
  @IsInt()
  @IsOptional()
  @Type(() => Number)
  status?: 0 | 1;
}
