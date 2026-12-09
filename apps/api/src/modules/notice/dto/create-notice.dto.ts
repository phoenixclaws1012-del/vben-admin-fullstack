import type { CreateNoticeInput, NoticeType } from '@vben/contracts';

import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

/**
 * 创建通知公告入参。
 */
export class CreateNoticeDto implements CreateNoticeInput {
  /** 正文，富文本 HTML；纯文本长度由前端限制在 2 万字符以内 */
  @ApiProperty()
  @IsString()
  @MaxLength(200_000)
  @MinLength(1)
  content!: string;

  /** 接收部门，空表示全员 */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(64)
  deptId?: null | string;

  /** 是否包含下级部门 */
  @ApiPropertyOptional({ default: false })
  @IsBoolean()
  @IsOptional()
  includeChild?: boolean;

  /** 备注 */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(255)
  remark?: null | string;

  /** 标题 */
  @ApiProperty()
  @IsString()
  @MaxLength(128)
  @MinLength(1)
  title!: string;

  /** 类型：1 通知、2 公告 */
  @ApiPropertyOptional({ enum: [1, 2], default: 1 })
  @IsIn([1, 2])
  @IsOptional()
  @Type(() => Number)
  type?: NoticeType;
}
