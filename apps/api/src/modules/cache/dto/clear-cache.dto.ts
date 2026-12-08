import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString } from 'class-validator';

/**
 * 清理缓存请求。
 */
export class ClearCacheDto {
  /** 分组键，如 menu、loginFail */
  @ApiProperty()
  @IsNotEmpty()
  @IsString()
  group!: string;
}
