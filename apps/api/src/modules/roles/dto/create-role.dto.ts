import type { CreateRoleInput } from '@vben/contracts';

import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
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

  /** 数据范围：1 全部、2 自定义部门、3 本部门、4 本部门及以下、5 仅本人、6 本人负责的部门 */
  @ApiPropertyOptional({ enum: [1, 2, 3, 4, 5, 6], default: 5 })
  @IsIn([1, 2, 3, 4, 5, 6])
  @IsInt()
  @IsOptional()
  @Type(() => Number)
  dataScope?: 1 | 2 | 3 | 4 | 5 | 6;

  /** 自定义数据范围下的部门 ID 列表 */
  @ApiPropertyOptional({ type: [String] })
  @IsArray()
  @IsOptional()
  @IsString({ each: true })
  @IsUUID('all', { each: true })
  deptIds?: string[];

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
