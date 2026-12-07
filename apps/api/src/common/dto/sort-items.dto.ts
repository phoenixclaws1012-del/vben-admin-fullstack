import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsInt,
  IsNotEmpty,
  IsString,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

/** 单条排序项 */
export class SortItemDto {
  @IsNotEmpty({ message: 'ID 不能为空' })
  @IsString({ message: 'ID 必须为字符串' })
  id!: string;

  @IsInt({ message: '排序值必须为整数' })
  @Max(99_999, { message: '排序值不能超过 99999' })
  @Min(0, { message: '排序值不能小于 0' })
  sort!: number;
}

/** 批量排序入参，用于菜单与部门的拖拽排序 */
export class SortItemsDto {
  @ArrayMaxSize(500, { message: '单次最多排序 500 条' })
  @ArrayMinSize(1, { message: '排序数据不能为空' })
  @IsArray({ message: '排序数据必须为数组' })
  @Type(() => SortItemDto)
  @ValidateNested({ each: true })
  items!: SortItemDto[];
}
