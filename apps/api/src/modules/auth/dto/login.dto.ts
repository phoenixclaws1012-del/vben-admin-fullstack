import type { LoginParams } from '@vben/contracts';

import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString } from 'class-validator';

/**
 * 账号密码登录参数。
 */
export class LoginDto implements LoginParams {
  /** 登录密码 */
  @ApiProperty({ example: '123456' })
  @IsNotEmpty()
  @IsString()
  password!: string;

  /** 登录用户名 */
  @ApiProperty({ example: 'vben' })
  @IsNotEmpty()
  @IsString()
  username!: string;
}
