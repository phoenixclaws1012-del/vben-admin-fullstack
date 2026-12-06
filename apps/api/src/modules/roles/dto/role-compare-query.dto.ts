import { ApiProperty } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';

/**
 * 角色权限对比参数。
 */
export class RoleCompareQueryDto {
  /** 左侧角色 ID */
  @ApiProperty()
  @IsUUID('all')
  leftId!: string;

  /** 右侧角色 ID */
  @ApiProperty()
  @IsUUID('all')
  rightId!: string;
}
