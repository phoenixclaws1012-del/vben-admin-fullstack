import type { CreateDeptInput } from '@vben/contracts';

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
 * 创建部门参数。
 */
export class CreateDeptDto implements CreateDeptInput {
  /** 联系邮箱 */
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(128)
  email?: null | string;

  /** 负责人历史文本 */
  @ApiPropertyOptional({ nullable: true, deprecated: true })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  leader?: null | string;

  /** 负责人用户 ID */
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  leaderId?: null | string;

  /** 部门名称 */
  @ApiProperty({ example: '研发部' })
  @IsString()
  @MaxLength(64)
  @MinLength(1)
  name!: string;

  /** 联系电话 */
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  phone?: null | string;

  /** 上级部门 ID，顶级部门为空 */
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  pid?: null | string;

  /** 备注 */
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  remark?: null | string;

  /** 同级排序值，越小越靠前 */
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
