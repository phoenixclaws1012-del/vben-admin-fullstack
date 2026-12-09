import { ApiProperty } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';

/**
 * 合并部门。
 *
 * 把源部门的用户、子部门与数据范围引用整体并入目标部门，然后删除源部门。
 */
export class MergeDeptDto {
  /** 源部门 ID */
  @ApiProperty()
  @IsUUID('all')
  sourceId!: string;

  /** 目标部门 ID */
  @ApiProperty()
  @IsUUID('all')
  targetId!: string;
}
