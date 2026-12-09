import type { CreatePostInput } from '@vben/contracts';

import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

/**
 * 创建岗位参数。
 */
export class CreatePostDto implements CreatePostInput {
  /** 岗位编码，创建后不可修改 */
  @ApiProperty({ example: 'dev' })
  @IsString()
  @Matches(/^[a-z][a-z0-9_-]{1,63}$/i, {
    message: '岗位编码需以字母开头，只能包含字母、数字、下划线和中划线',
  })
  @MaxLength(64)
  @MinLength(2)
  code!: string;

  /** 岗位名称 */
  @ApiProperty({ example: '前端开发' })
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
}
