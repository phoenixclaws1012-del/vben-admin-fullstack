import type { CreateRoleInput } from '@vben/contracts';

import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

/**
 * 创建角色参数。
 */
export class CreateRoleDto implements CreateRoleInput {
  /** 角色编码；不传时后端自动生成 */
  @ApiPropertyOptional({ example: 'admin' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  code?: string;

  /** 角色名称 */
  @ApiProperty({ example: '管理员' })
  @IsString()
  @MaxLength(64)
  @MinLength(1)
  name!: string;

  /** 授权的菜单/按钮 ID 列表 */
  @ApiPropertyOptional({ type: [String] })
  @IsArray()
  @IsOptional()
  @IsString({ each: true })
  permissions?: string[];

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
