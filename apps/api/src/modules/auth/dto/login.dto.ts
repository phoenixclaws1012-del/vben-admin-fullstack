import type { LoginParams } from '@vben/contracts';

import { ApiProperty } from '@nestjs/swagger';
import { Allow, IsNotEmpty, IsString } from 'class-validator';

/**
 * 账号密码登录参数。
 */
export class LoginDto implements LoginParams {
  /** 兼容旧版演示前端的滑块验证码，仅前端校验 */
  @Allow()
  captcha?: boolean;

  /** 图形验证码内容，开启验证码时必填 */
  @Allow()
  captchaCode?: string;

  /** 图形验证码 ID，开启验证码时必填 */
  @Allow()
  captchaId?: string;

  /** 登录密码 */
  @ApiProperty({ example: '123456' })
  @IsNotEmpty()
  @IsString()
  password!: string;

  /** 兼容旧版演示前端附带的账号快捷选择，不参与后端认证 */
  @Allow()
  selectAccount?: string;

  /** 登录用户名 */
  @ApiProperty({ example: 'vben' })
  @IsNotEmpty()
  @IsString()
  username!: string;
}
