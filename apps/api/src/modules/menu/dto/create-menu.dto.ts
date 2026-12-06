import type { CreateMenuInput, MenuType } from '@vben/contracts';

import { MENU_TYPES } from '@vben/contracts';

import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

/**
 * 创建菜单参数。
 */
export class CreateMenuDto implements CreateMenuInput {
  /** 权限标识，例如 System:Menu:Create */
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(128)
  authCode?: null | string;

  /** 页面组件路径 */
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  component?: null | string;

  /** 路由元信息，结构对应前端 RouteMeta */
  @ApiPropertyOptional({ type: Object })
  @IsObject()
  @IsOptional()
  meta?: Record<string, any>;

  /** 路由名称，全局唯一 */
  @ApiProperty({ example: 'SystemMenu' })
  @IsString()
  @MaxLength(64)
  @MinLength(1)
  name!: string;

  /** 路由地址；按钮类型可为空 */
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  path?: null | string;

  /** 上级菜单 ID，顶级菜单为空 */
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  pid?: null | string;

  /** 重定向地址 */
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  redirect?: null | string;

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

  /** 菜单类型 */
  @ApiProperty({ enum: MENU_TYPES, default: 'menu' })
  @IsIn(MENU_TYPES)
  @IsString()
  type!: MenuType;
}
