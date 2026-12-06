import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

/**
 * 更新当前用户个人资料参数。
 */
export class UpdateProfileDto {
  /** 个人简介 */
  @ApiPropertyOptional({ maxLength: 255 })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  introduction?: string;

  /** 姓名 */
  @ApiPropertyOptional({ maxLength: 64 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  @MinLength(1, { message: '姓名不能为空' })
  realName?: string;
}
