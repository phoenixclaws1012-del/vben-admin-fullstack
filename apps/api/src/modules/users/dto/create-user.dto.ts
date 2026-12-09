import type { CreateUserInput } from '@vben/contracts';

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
 * 创建用户参数。
 */
export class CreateUserDto implements CreateUserInput {
  /** 所属部门 ID */
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @IsUUID('all')
  deptId?: null | string;

  /** 性别：0 未知、1 男、2 女 */
  @ApiPropertyOptional({ enum: [0, 1, 2], default: 0 })
  @IsIn([0, 1, 2])
  @IsInt()
  @IsOptional()
  @Type(() => Number)
  gender?: 0 | 1 | 2;

  /** 登录后的默认首页 */
  @ApiPropertyOptional({ default: '/dashboard/workspace' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  homePath?: string;

  /** 用户昵称/姓名 */
  @ApiProperty({ example: 'Vben' })
  @IsString()
  @MaxLength(64)
  @MinLength(1)
  name!: string;

  /** 初始登录密码；不传时按系统初始密码策略生成或取固定值 */
  @ApiPropertyOptional({ example: 'InitPass123' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  password?: string;

  /** 岗位 ID 列表 */
  @ApiPropertyOptional({ type: [String], example: [] })
  @IsArray()
  @IsOptional()
  @IsString({ each: true })
  @IsUUID('all', { each: true })
  postIds?: string[];

  /** 备注 */
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  remark?: null | string;

  /** 角色编码列表 */
  @ApiPropertyOptional({ type: [String], example: ['user'] })
  @IsArray()
  @IsOptional()
  @IsString({ each: true })
  roles?: string[];

  /** 状态：1 启用、0 禁用 */
  @ApiPropertyOptional({ enum: [0, 1], default: 1 })
  @IsIn([0, 1])
  @IsInt()
  @IsOptional()
  @Type(() => Number)
  status?: 0 | 1;

  /** 登录用户名；不传时后端自动生成 */
  @ApiPropertyOptional({ example: 'vben' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  username?: string;
}
