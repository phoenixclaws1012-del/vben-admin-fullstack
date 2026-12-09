import { ApiProperty } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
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
 * 批量调整用户部门。
 *
 * 所有用户整体调整到同一个目标部门。
 */
export class BatchUserDeptDto {
  /** 目标部门 ID */
  @ApiProperty()
  @IsUUID('all')
  deptId!: string;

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

/**
 * 批量设置用户岗位。
 *
 * 传入的岗位列表会整体覆盖这些用户原有的岗位；传空数组表示清空。
 */
export class BatchUserPostsDto {
  /** 用户 ID 列表 */
  @ApiProperty({ type: [String] })
  @ArrayMaxSize(200)
  @ArrayMinSize(1)
  @IsArray()
  @IsUUID('all', { each: true })
  ids!: string[];

  /** 目标岗位 ID 列表，空数组表示清空岗位 */
  @ApiProperty({ required: false, type: [String] })
  @ArrayMaxSize(20)
  @IsArray()
  @IsOptional()
  @IsUUID('all', { each: true })
  postIds?: string[];
}
