import type { SetTimezoneInput } from '@vben/contracts';

import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString } from 'class-validator';

/**
 * 设置时区参数。
 */
export class SetTimezoneDto implements SetTimezoneInput {
  /** IANA 时区名，例如 Asia/Shanghai */
  @ApiProperty({ example: 'Asia/Shanghai' })
  @IsNotEmpty()
  @IsString()
  timezone!: string;
}
