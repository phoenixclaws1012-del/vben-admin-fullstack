import { ApiProperty } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsUUID,
} from 'class-validator';

/**
 * 批量修改用户状态。
 */
export class BatchUserStatusDto {
  /** 用户 ID 列表 */
  @ApiProperty({ type: [String] })
  @ArrayMaxSize(200)
  @ArrayMinSize(1)
  @IsArray()
  @IsUUID('all', { each: true })
  ids!: string[];

  /** 目标状态：1 启用、0 禁用 */
  @ApiProperty({ enum: [0, 1] })
  @IsIn([0, 1])
  @IsInt()
  status!: 0 | 1;
}

/**
 * 批量删除用户。
 */
export class BatchUserDeleteDto {
  /** 用户 ID 列表 */
  @ApiProperty({ type: [String] })
  @ArrayMaxSize(200)
  @ArrayMinSize(1)
  @IsArray()
  @IsUUID('all', { each: true })
  ids!: string[];
}

/**
 * 批量查询用户负责的部门。
 */
export class BatchUserLeaderDeptsDto {
  /** 用户 ID 列表 */
  @ApiProperty({ type: [String] })
  @ArrayMaxSize(200)
  @ArrayMinSize(1)
  @IsArray()
  @IsUUID('all', { each: true })
  ids!: string[];
}
